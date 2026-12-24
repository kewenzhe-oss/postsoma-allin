from poker_engine import PokerTable
from engine_info import Player, Action
from game_info import GameAction
from online.ai_action_parser import parse_response

def table():
    t = PokerTable()
    a, b = Player('a', 200), Player('b', 200)
    t.players = [a, b]
    t.current_bet = 10
    return t, a, b

def test_previous_raise_increment_controls_minimum():
    t, a, b = table()
    assert t.process_action(a, Action.RAISE, 30)
    assert t.last_full_raise == 20
    assert not t.process_action(b, Action.RAISE, 49)
    assert t.process_action(b, Action.RAISE, 50)
    assert t.last_full_raise == 20
    assert t.process_action(a, Action.RAISE, 70)

def test_short_all_in_does_not_reopen_for_prior_raiser():
    t, a, b = table()
    assert t.process_action(a, Action.RAISE, 30)
    b.chips = 35
    assert t.process_action(b, Action.ALL_IN)
    assert t.current_bet == 35
    assert t.last_full_raise == 20
    assert not t.can_raise(a)
    assert not t.process_action(a, Action.ALL_IN)
    assert t.process_action(a, Action.CALL)

def test_full_all_in_reopens_and_new_street_resets():
    t = PokerTable()
    a, b, c = Player('a', 200), Player('b', 200), Player('c', 200)
    t.players = [a, b, c]
    t.current_bet = 10
    assert t.process_action(a, Action.RAISE, 30)
    b.chips = 50
    assert t.process_action(b, Action.ALL_IN)
    assert t.current_bet == 50
    assert t.last_full_raise == 20
    assert t.can_raise(a)
    assert t.process_action(a, Action.RAISE, 70)
    t.initialize_deck()
    t.move_to_next_stage()
    assert t.last_full_raise == 10
    assert not t.acted_at_bet


def test_heads_up_opponent_all_in_cannot_be_raised():
    t = PokerTable()
    a, b = Player('a', 100), Player('b', 100)
    t.players = [a, b]
    t.current_bet = 10
    assert t.process_action(a, Action.RAISE, 30)
    b.chips = 50
    assert t.process_action(b, Action.ALL_IN)
    assert t.current_bet == 50
    assert not t.can_raise(a)
    assert not t.process_action(a, Action.RAISE, 70)
    assert not t.process_action(a, Action.ALL_IN)
    assert t.process_action(a, Action.CALL)
    assert a.bet_in_round == 50
    assert a.chips == 50
    assert b.all_in


def test_short_stack_all_in_call_is_allowed_facing_all_in():
    t = PokerTable()
    a, b = Player('a', 100), Player('b', 40)
    t.players = [a, b]
    assert t.process_action(a, Action.ALL_IN)
    assert t.current_bet == 100
    assert not t.can_raise(b)
    assert t.process_action(b, Action.ALL_IN)
    assert b.all_in
    assert b.bet_in_round == 40
    assert b.chips == 0
    assert t.current_bet == 100
    assert t.is_round_complete()

    t.award_pot([a])
    rows = {p['player_id']: p for p in t.last_settlement['players']}
    assert rows['a']['received'] == 80
    assert rows['a']['returned'] == 60
    assert rows['a']['net_change'] == 40
    assert rows['b']['net_change'] == -40
    assert t.last_settlement['contested_pot'] == 80
    assert a.chips + b.chips == 140


def test_short_stack_can_call_all_in_with_call_action():
    t = PokerTable()
    a, b = Player('a', 100), Player('b', 40)
    t.players = [a, b]
    assert t.process_action(a, Action.ALL_IN)
    assert t.process_action(b, Action.CALL)
    assert b.all_in
    assert b.bet_in_round == 40
    assert b.chips == 0


def test_raise_to_history_keeps_legacy_amount_and_optional_target():
    t = PokerTable(small_blind=5, big_blind=10)
    a, b = Player('a', 995), Player('b', 990)
    a.bet_in_round = 5
    a.total_bet = 5
    b.bet_in_round = 10
    b.total_bet = 10
    t.players = [a, b]
    t.pot = 15
    t.current_bet = 10

    assert t.process_action(a, Action.RAISE, 30)
    last = t.action_history[-1]
    assert last.action == Action.RAISE
    assert last.amount == 25
    assert last.raise_to == 30
    assert t.game_log[-1]["amount"] == 25
    assert t.game_log[-1]["raise_to"] == 30

    # Default construction remains compatible with legacy callers.
    legacy_action = GameAction(hand_number=1, amount=25)
    assert legacy_action.raise_to is None


def test_online_mode_releases_previous_hand_result_history():
    t = PokerTable(record_game_log=False)
    a, b = Player('a', 1000), Player('b', 1000)
    t.add_player(a)
    t.add_player(b)

    t.start_new_hand()
    first_hand = t.hand_number
    t.game_result_log[first_hand] = object()

    t.start_new_hand()

    assert first_hand not in t.game_result_log
    assert t.game_result_log == {}


def test_malformed_metadata_and_failure_do_not_force_call():
    actions=[{'action':'FOLD'},{'action':'CALL','amount':10}]
    assert parse_response('invalid',actions).action == 'FOLD'
    assert parse_response('{"action":"CALL","confidence":"oops","strategy_tags":null}',actions).action == 'CALL'
