from poker_engine import PokerTable
from engine_info import Card, Player, Suit


def _make_table(a_bet, b_bet):
    t=PokerTable()
    a,b=Player('a',100-a_bet),Player('b',100-b_bet)
    a.total_bet=a_bet
    b.total_bet=b_bet
    t.players=[a,b]
    t.pot=a_bet+b_bet
    return t,a,b


def _make_multiway(spec):
    """spec: [(name, chips_after_bet, total_bet, folded), ...]"""
    t = PokerTable()
    players = []
    for name, chips, total_bet, folded in spec:
        player = Player(name, chips)
        player.total_bet = total_bet
        player.folded = folded
        players.append(player)
    t.players = players
    t.pot = sum(p.total_bet for p in players)
    return t, players


def _rows(table):
    return {p['player_id']: p for p in table.last_settlement['players']}


def _winner_amounts(table):
    result = table.game_result_log[table.hand_number]
    return {w.player_name: w.amount for w in result.winners}


def test_short_stack_win_returns_unmatched_excess():
    t,a,b=_make_table(20,60)
    t.award_pot([a])
    rows={p['player_id']:p for p in t.last_settlement['players']}
    assert rows['a']['received']==40
    assert rows['a']['net_change']==20
    assert rows['b']['returned']==40
    assert rows['b']['net_change']==-20
    assert t.last_settlement['contested_pot']==40
    assert a.chips+b.chips==200


def test_equal_hand_split_and_refund():
    t,a,b=_make_table(20,60)
    t.award_pot([a,b])
    rows=t.last_settlement['players']
    assert [p['received'] for p in rows]==[20,20]
    assert [p['net_change'] for p in rows]==[0,0]
    assert sum(p['returned'] for p in rows)==40
    assert a.chips==b.chips==100


def test_multiway_side_pot_selects_winner_per_layer():
    # a short all-in 20 with best hand; b covers 60 with second-best hand;
    # c folded after 60. Main pot goes to a, side pot goes to b, c wins nothing.
    t, (a, b, c) = _make_multiway([
        ('a', 0, 20, False),
        ('b', 40, 60, False),
        ('c', 40, 60, True),
    ])
    t.community_cards = [
        Card(Suit.SPADE, 2), Card(Suit.HEART, 7), Card(Suit.DIAMOND, 10),
        Card(Suit.CLUB, 13), Card(Suit.SPADE, 14),
    ]
    a.hand = [Card(Suit.HEART, 14), Card(Suit.DIAMOND, 14)]  # trips aces
    b.hand = [Card(Suit.CLUB, 14), Card(Suit.HEART, 13)]     # two pair, aces and kings
    c.hand = [Card(Suit.CLUB, 2), Card(Suit.HEART, 2)]

    t.showdown()

    rows = _rows(t)
    assert rows['a']['received'] == 60
    assert rows['a']['net_change'] == 40
    assert rows['b']['received'] == 80
    assert rows['b']['net_change'] == 20
    assert rows['c']['received'] == 0
    assert rows['c']['returned'] == 0
    assert rows['c']['net_change'] == -60
    assert t.last_settlement['contested_pot'] == 140
    assert sum(p['net_change'] for p in rows.values()) == 0
    assert _winner_amounts(t) == {'a': 60, 'b': 80}
    assert a.chips + b.chips + c.chips == 220


def test_fold_refunds_only_single_contributor_layer():
    # a folded after 60; b is the sole survivor with 20; c folded after 20.
    # Layer 0-20 is contested and won by b; layer 20-60 is unmatched and refunded to a.
    t, (a, b, c) = _make_multiway([
        ('a', 40, 60, True),
        ('b', 0, 20, False),
        ('c', 80, 20, True),
    ])
    t.award_pot([b])

    rows = _rows(t)
    assert rows['a']['received'] == 0
    assert rows['a']['returned'] == 40
    assert rows['a']['net_change'] == -20
    assert rows['b']['received'] == 60
    assert rows['b']['net_change'] == 40
    assert rows['c']['returned'] == 0
    assert rows['c']['net_change'] == -20
    assert t.last_settlement['contested_pot'] == 60
    assert sum(p['net_change'] for p in rows.values()) == 0
    assert _winner_amounts(t) == {'b': 60}
    assert a.chips + b.chips + c.chips == 220


def test_fold_dead_money_above_short_survivor_is_not_refunded():
    # Two folded contributors form a matched layer above the short survivor.
    # Only unmatched single-contributor layers are refunded.
    t, (a, b, c) = _make_multiway([
        ('a', 40, 60, True),
        ('b', 0, 20, False),
        ('c', 40, 60, True),
    ])
    t.award_pot([b])

    rows = _rows(t)
    assert rows['a']['returned'] == 0
    assert rows['c']['returned'] == 0
    assert rows['b']['received'] == 140
    assert rows['b']['net_change'] == 120
    assert t.last_settlement['contested_pot'] == 140
    assert sum(p['net_change'] for p in rows.values()) == 0
    assert a.chips + b.chips + c.chips == 220


def test_dead_money_layer_uses_hand_strength_instead_of_splitting():
    # a and c folded at 60. Live b and d each reached only 20.
    # Both the main layer and the folded-only dead-money layer go to the best live hand.
    t, (a, b, c, d) = _make_multiway([
        ('a', 40, 60, True),
        ('b', 0, 20, False),
        ('c', 40, 60, True),
        ('d', 80, 20, False),
    ])
    t.community_cards = [
        Card(Suit.SPADE, 14), Card(Suit.HEART, 13), Card(Suit.DIAMOND, 12),
        Card(Suit.CLUB, 7), Card(Suit.SPADE, 2),
    ]
    b.hand = [Card(Suit.HEART, 14), Card(Suit.DIAMOND, 3)]
    d.hand = [Card(Suit.CLUB, 13), Card(Suit.HEART, 4)]

    t.showdown()

    rows = _rows(t)
    assert rows['b']['received'] == 160
    assert rows['d']['received'] == 0
    assert rows['b']['net_change'] == 140
    assert rows['d']['net_change'] == -20
    assert t.last_settlement['contested_pot'] == 160
    assert sum(p['net_change'] for p in rows.values()) == 0
    assert a.chips + b.chips + c.chips + d.chips == 320


def test_multiway_tie_splits_main_pot_and_side_pot_has_own_winner():
    # a and b tie with a king-high straight; a is short all-in 20, b covers 60.
    # c has a worse pair and covers 60. Main pot splits a/b; side pot goes to b.
    t, (a, b, c) = _make_multiway([
        ('a', 0, 20, False),
        ('b', 40, 60, False),
        ('c', 40, 60, False),
    ])
    t.community_cards = [
        Card(Suit.SPADE, 9), Card(Suit.HEART, 10), Card(Suit.DIAMOND, 11),
        Card(Suit.CLUB, 12), Card(Suit.SPADE, 2),
    ]
    a.hand = [Card(Suit.HEART, 13), Card(Suit.DIAMOND, 3)]
    b.hand = [Card(Suit.CLUB, 13), Card(Suit.HEART, 4)]
    c.hand = [Card(Suit.HEART, 14), Card(Suit.DIAMOND, 14)]

    t.showdown()

    rows = _rows(t)
    assert rows['a']['received'] == 30
    assert rows['b']['received'] == 110
    assert rows['c']['received'] == 0
    assert t.last_settlement['contested_pot'] == 140
    assert _winner_amounts(t) == {'a': 30, 'b': 110}
    assert sum(p['net_change'] for p in rows.values()) == 0
    assert a.chips + b.chips + c.chips == 220


def test_tie_odd_chip_still_conserves_chips_and_excludes_folded():
    # a and b tie on the board; c folded after matching 11 chips.
    t, (a, b, c) = _make_multiway([
        ('a', 89, 11, False),
        ('b', 89, 11, False),
        ('c', 89, 11, True),
    ])
    t.community_cards = [
        Card(Suit.SPADE, 14), Card(Suit.HEART, 14), Card(Suit.DIAMOND, 13),
        Card(Suit.CLUB, 12), Card(Suit.SPADE, 11),
    ]
    a.hand = [Card(Suit.CLUB, 3), Card(Suit.HEART, 4)]
    b.hand = [Card(Suit.DIAMOND, 5), Card(Suit.CLUB, 6)]
    c.hand = [Card(Suit.HEART, 13), Card(Suit.DIAMOND, 13)]

    t.showdown()

    rows = _rows(t)
    assert rows['c']['received'] == 0
    assert rows['c']['returned'] == 0
    assert rows['a']['received'] + rows['b']['received'] == 33
    assert {rows['a']['received'], rows['b']['received']} == {16, 17}
    assert rows['b']['received'] == 17
    assert next(
        pot for pot in t.game_log[-1]['side_pots']
        if pot['pot_level'] == 1
    )['odd_chip_winner'] == 'b'
    assert t.last_settlement['contested_pot'] == 33
    assert sum(p['net_change'] for p in rows.values()) == 0
    assert a.chips + b.chips + c.chips == 300


def test_award_pot_is_idempotent_once_pot_is_cleared():
    t, a, b = _make_table(20, 60)
    t.award_pot([a])
    chips_after_first_settlement = (a.chips, b.chips)
    t.award_pot([a])
    assert (a.chips, b.chips) == chips_after_first_settlement
