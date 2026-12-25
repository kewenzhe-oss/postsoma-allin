import pytest
from engine_info import GameStage
from online.engine_adapter import OnlinePokerEngineAdapter
from online.schemas import PublicGameState, PrivateGameState

def test_cannot_start_hand_with_less_than_two_players():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    assert adapter.can_start_hand() is False
    with pytest.raises(ValueError):
        adapter.start_hand()

def test_only_two_players_allowed():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    with pytest.raises(ValueError):
        adapter.add_player("p3", "Player 3")

def test_duplicate_player_id_rejected():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    with pytest.raises(ValueError):
        adapter.add_player("p1", "Player 1")

def test_start_hand_deals_private_cards_without_leaking_to_public_state():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()
    
    public_state = adapter.get_public_state()
    # Check that public state does not leak hole cards
    assert not hasattr(public_state, "hole_cards")
    for player in public_state.players:
        assert not hasattr(player, "hole_cards")
        
    p1_private = adapter.get_private_state("p1")
    p2_private = adapter.get_private_state("p2")
    
    assert len(p1_private.private_player_state.hole_cards) == 2
    assert len(p2_private.private_player_state.hole_cards) == 2
    assert p1_private.private_player_state.hole_cards != p2_private.private_player_state.hole_cards

def test_blinds_posted_reports_short_stack_contributions():
    adapter = OnlinePokerEngineAdapter(small_blind=5, big_blind=10, initial_chips=1000)
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.table.players[0].chips = 3

    events = adapter.start_hand()
    blinds = next(event.payload for event in events if event.type == "blinds_posted")
    public_state = adapter.get_public_state()

    assert blinds["small_blind"] == 3
    assert blinds["big_blind"] == 10
    assert blinds["pot"] == 13
    assert public_state.small_blind == 5
    assert public_state.big_blind == 10

def test_current_turn_player_is_available_after_start_hand():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()
    
    current_turn = adapter.current_turn_player_id()
    assert current_turn is not None
    assert current_turn in ["p1", "p2"]
    
    for player_id in ["p1", "p2"]:
        if player_id == current_turn:
            assert adapter.is_player_turn(player_id) is True
        else:
            assert adapter.is_player_turn(player_id) is False

def test_non_turn_player_action_is_rejected_and_state_not_mutated():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()
    
    current_turn = adapter.current_turn_player_id()
    non_turn = "p2" if current_turn == "p1" else "p1"
    
    public_state_before = adapter.get_public_state()
    
    result = adapter.submit_action(non_turn, "FOLD")
    assert result.accepted is False
    
    public_state_after = adapter.get_public_state()
    assert public_state_before == public_state_after

def test_current_player_can_fold():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()
    
    current_turn = adapter.current_turn_player_id()
    
    result = adapter.submit_action(current_turn, "FOLD")
    assert result.accepted is True
    
    event_types = [e.type for e in result.events]
    assert "player_action_applied" in event_types
    # PokerEngine automatically moves to showdown or finishes the round if folded
    # which causes a state change.
    
def test_public_state_after_action_contains_pot_chips_stage_and_turn_but_no_hole_cards():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()
    
    current_turn = adapter.current_turn_player_id()
    result = adapter.submit_action(current_turn, "CALL")
    assert result.accepted is True
    
    public_state = adapter.get_public_state()
    assert hasattr(public_state, "pot")
    assert hasattr(public_state, "current_bet")
    assert hasattr(public_state, "stage")
    assert hasattr(public_state, "current_turn_player_id")
    for player in public_state.players:
        assert hasattr(player, "chips")
        assert not hasattr(player, "hole_cards")

def test_event_sequence_increments_monotonically():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()
    
    current_turn = adapter.current_turn_player_id()
    adapter.submit_action(current_turn, "CALL")
    
    log = adapter.event_log()
    assert len(log) > 0
    
    seqs = [e.seq for e in log]
    # Check monotonic
    for i in range(1, len(seqs)):
        assert seqs[i] > seqs[i-1]

def test_unknown_player_private_state_rejected():
    adapter = OnlinePokerEngineAdapter()
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()
    
    with pytest.raises(ValueError):
        adapter.get_private_state("unknown")


def test_heads_up_opponent_all_in_disables_real_raise_and_keeps_call():
    adapter = OnlinePokerEngineAdapter(small_blind=5, big_blind=10, initial_chips=1000)
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    sb_player = adapter.table.players[0]
    sb_player.chips = 100
    adapter.start_hand()

    sb_id = adapter.current_turn_player_id()
    bb_id = "p2" if sb_id == "p1" else "p1"
    bb_player = next(p for p in adapter.table.players if p.name == bb_id)

    assert adapter.submit_action(sb_id, "ALL_IN", step_all_in=True).accepted is True
    assert adapter.current_turn_player_id() == bb_id

    actions = adapter.get_available_actions(bb_id)
    action_names = [a.action for a in actions]
    assert "FOLD" in action_names
    assert "CALL" in action_names
    assert "RAISE" not in action_names
    assert "ALL_IN" not in action_names

    before = (bb_player.chips, bb_player.bet_in_round, adapter.table.pot, adapter.table.current_bet)
    assert adapter.submit_action(bb_id, "RAISE", amount=200).accepted is False
    assert adapter.submit_action(bb_id, "ALL_IN").accepted is False
    assert (bb_player.chips, bb_player.bet_in_round, adapter.table.pot, adapter.table.current_bet) == before

    result = adapter.submit_action(bb_id, "CALL")
    assert result.accepted is True
    assert any(e.type == "hand_finished" for e in result.events)
    assert adapter.table.stage == GameStage.SHOWDOWN
    assert sum(p.chips for p in adapter.table.players) == 1100
    assert adapter.get_public_state().current_turn_player_id is None


def test_short_stack_all_in_call_is_accepted_when_facing_all_in():
    adapter = OnlinePokerEngineAdapter(small_blind=5, big_blind=10, initial_chips=1000)
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.table.players[1].chips = 40
    adapter.start_hand()

    sb_id = adapter.current_turn_player_id()
    bb_id = "p2" if sb_id == "p1" else "p1"
    assert adapter.submit_action(sb_id, "ALL_IN", step_all_in=True).accepted is True

    actions = adapter.get_available_actions(bb_id)
    action_names = [a.action for a in actions]
    assert action_names == ["FOLD", "ALL_IN"]
    assert next(a for a in actions if a.action == "ALL_IN").amount == 30

    result = adapter.submit_action(bb_id, "ALL_IN")
    assert result.accepted is True
    finished = next(e.payload for e in result.events if e.type == "hand_finished")
    assert finished["ended_by"] == "showdown"
    assert finished["awarded_pot"] == 80
    assert sum(p.chips for p in adapter.table.players) == 1040
    assert sum(w["amount"] for w in finished["winners"]) == finished["awarded_pot"]
    rows = {p["player_id"]: p for p in finished["settlements"]}
    assert sum(p["net_change"] for p in rows.values()) == 0


def test_all_in_lockdown_has_no_fake_turn_and_advances_one_street():
    adapter = OnlinePokerEngineAdapter(small_blind=5, big_blind=10, initial_chips=1000)
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.table.players[0].chips = 100
    adapter.start_hand()

    sb_id = adapter.current_turn_player_id()
    bb_id = "p2" if sb_id == "p1" else "p1"
    assert adapter.submit_action(sb_id, "ALL_IN", step_all_in=True).accepted is True
    result = adapter.submit_action(bb_id, "CALL", step_all_in=True)
    assert result.accepted is True

    assert adapter.table.stage == GameStage.FLOP
    assert adapter.is_all_in_lockdown() is True
    assert adapter.current_turn_player_id() is None
    assert adapter.is_player_turn(bb_id) is False
    assert adapter.get_available_actions(bb_id) == []
    assert adapter.submit_action(bb_id, "CHECK").accepted is False

    for expected_stage in (GameStage.TURN, GameStage.RIVER, GameStage.SHOWDOWN):
        events = adapter.advance_single_street()
        assert adapter.table.stage == expected_stage
        assert adapter.current_turn_player_id() is None
        if expected_stage == GameStage.SHOWDOWN:
            assert any(e.type == "hand_finished" for e in events)
            assert adapter.can_advance_street() is False
        else:
            assert adapter.can_advance_street() is True

    assert adapter.advance_single_street() == []
    assert sum(p.chips for p in adapter.table.players) == 1100


def test_start_hand_and_advance_street_guards_preserve_state():
    adapter = OnlinePokerEngineAdapter(small_blind=5, big_blind=10, initial_chips=1000)
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")

    assert adapter.get_public_state().game_status == "waiting_for_players"
    assert adapter.current_turn_player_id() is None
    assert adapter.get_available_actions("p1") == []
    assert adapter.advance_single_street() == []
    assert adapter.table.hand_number == 0

    adapter.start_hand()
    assert adapter.get_public_state().game_status == "in_hand"
    assert adapter.table.hand_number == 1
    current_turn = adapter.current_turn_player_id()
    assert current_turn is not None

    snapshot = (
        adapter.table.hand_number,
        adapter.table.stage,
        adapter.table.pot,
        list(adapter.table.community_cards),
        [(p.chips, p.bet_in_round, p.total_bet) for p in adapter.table.players],
    )
    with pytest.raises(ValueError):
        adapter.start_hand()
    assert adapter.advance_single_street() == []
    assert snapshot == (
        adapter.table.hand_number,
        adapter.table.stage,
        adapter.table.pot,
        list(adapter.table.community_cards),
        [(p.chips, p.bet_in_round, p.total_bet) for p in adapter.table.players],
    )

    fold_result = adapter.submit_action(current_turn, "FOLD")
    assert fold_result.accepted is True
    public_after_fold = adapter.get_public_state()
    assert public_after_fold.game_status == "hand_finished"
    assert public_after_fold.current_turn_player_id is None
    assert public_after_fold.can_start_next_hand is True
    assert adapter.advance_single_street() == []

    next_events = adapter.start_hand()
    assert any(e.type == "hand_started" and e.payload["hand_number"] == 2 for e in next_events)
    assert adapter.table.hand_number == 2
    assert adapter.get_public_state().game_status == "in_hand"
    assert adapter.get_public_state().can_start_next_hand is False


def test_start_hand_rejected_when_a_player_has_no_chips():
    adapter = OnlinePokerEngineAdapter(initial_chips=1000)
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.table.players[0].chips = 0

    assert adapter.can_start_hand() is False
    with pytest.raises(ValueError):
        adapter.start_hand()
    assert adapter.table.hand_number == 0


def test_showdown_and_game_over_status_are_consistent_with_next_hand():
    adapter = OnlinePokerEngineAdapter(small_blind=5, big_blind=10, initial_chips=1000)
    adapter.add_player("p1", "Player 1")
    adapter.add_player("p2", "Player 2")
    adapter.start_hand()

    sb_id = adapter.current_turn_player_id()
    bb_id = "p2" if sb_id == "p1" else "p1"
    adapter.submit_action(sb_id, "CALL")
    adapter.submit_action(bb_id, "CHECK")

    for _ in range(3):
        first = adapter.current_turn_player_id()
        second = "p2" if first == "p1" else "p1"
        adapter.submit_action(first, "CHECK")
        adapter.submit_action(second, "CHECK")

    public_state = adapter.get_public_state()
    assert adapter.table.stage == GameStage.SHOWDOWN
    assert public_state.game_status == "showdown"
    assert public_state.current_turn_player_id is None
    assert public_state.can_start_next_hand is True
    assert sum(p.chips for p in adapter.table.players) == 2000

    adapter.start_hand()
    assert adapter.table.hand_number == 2
    assert adapter.get_public_state().game_status == "in_hand"

    adapter._game_over = True
    game_over_state = adapter.get_public_state()
    assert game_over_state.game_status == "game_over"
    assert game_over_state.can_start_next_hand is False
    assert adapter.can_start_hand() is False
    with pytest.raises(ValueError):
        adapter.start_hand()
