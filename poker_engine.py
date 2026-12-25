# poker_engine.py
# 德州扑克游戏引擎

import random
import secrets
import json
import os
import itertools
from typing import List, Dict, Any, Tuple, Optional
from enum import Enum
from game_info import GameAction, GameResult, GameWinnerInfo
from engine_info import Card, Action, GameStage, Player, Suit


class HandRank(Enum):
    """牌型大小枚举"""
    HIGH_CARD = 1  # 高牌
    ONE_PAIR = 2  # 一对
    TWO_PAIR = 3  # 两对
    THREE_OF_A_KIND = 4  # 三条
    STRAIGHT = 5  # 顺子
    FLUSH = 6  # 同花
    FULL_HOUSE = 7  # 葫芦
    FOUR_OF_A_KIND = 8  # 四条
    STRAIGHT_FLUSH = 9  # 同花顺
    ROYAL_FLUSH = 10  # 皇家同花顺


class _DiscardLog(list):
    """game_log stand-in for long-lived online rooms: records nothing."""

    def append(self, item):
        pass


class PokerTable:
    """德州扑克牌桌类"""

    def __init__(self, small_blind: int = 5, big_blind: int = 10, max_players: int = 10,
                 record_game_log: bool = True):
        self.players: List[Player] = []
        self.deck: List[Card] = []
        self.community_cards: List[Card] = []
        self.small_blind = small_blind
        self.big_blind = big_blind
        self.max_players = max_players
        self.pot = 0  # 底池
        self.current_bet = 0  # 当前回合最高下注额
        self.last_full_raise = big_blind
        self.acted_at_bet = {}
        self.dealer_position = 0  # 庄家位置
        self.current_player_idx = 0  # 当前行动玩家索引
        self.stage = GameStage.PREFLOP  # 当前游戏阶段
        self.hand_number = 0  # 当前是第几手牌
        self.action_history: List[GameAction] = []  # 行动历史
        self.record_game_log = record_game_log
        self.game_log: List[Dict[str, Any]] = [] if record_game_log else _DiscardLog()  # 游戏日志
        self.game_result_log: Dict[int, GameResult] = {}
        self.last_awarded_pot = 0  # 记录最近一次结算的奖池额度

    def add_player(self, player: Player) -> bool:
        """添加玩家到牌桌"""
        if len(self.players) >= self.max_players:
            return False
        self.players.append(player)
        return True

    def remove_player(self, player_name: str) -> bool:
        """从牌桌移除玩家"""
        for i, player in enumerate(self.players):
            if player.name == player_name:
                self.players.pop(i)
                return True
        return False

    def initialize_deck(self):
        """初始化一副牌"""
        self.deck = []
        for suit in Suit:
            for value in range(2, 15):  # 2-14 (2-A)
                self.deck.append(Card(suit, value))
        secrets.SystemRandom().shuffle(self.deck)

    def deal_hole_cards(self):
        """发放底牌给每个玩家"""
        for _ in range(2):  # 每个玩家发2张底牌
            for player in self.players:
                if player.is_active and not player.folded:
                    player.receive_card(self.deck.pop())

    def deal_community_cards(self, count: int):
        """发放公共牌"""
        for _ in range(count):
            self.community_cards.append(self.deck.pop())

    def post_blinds(self):
        """下盲注，确保只有活跃玩家才能被选为大小盲"""
        active_players = [p for p in self.players if p.is_active]
        if len(active_players) < 2:
            return

        if len(active_players) == 2:
            # 1v1 Heads-Up 规则：庄家 (dealer_position) 为小盲 SB，非庄家为大盲 BB
            sb_pos = self.dealer_position
            while not self.players[sb_pos].is_active:
                sb_pos = (sb_pos + 1) % len(self.players)
            bb_pos = (sb_pos + 1) % len(self.players)
            while not self.players[bb_pos].is_active:
                bb_pos = (bb_pos + 1) % len(self.players)
            first_actor_pos = sb_pos  # 翻前小盲/庄家先行动
        else:
            # 多人桌规则：从庄家后开始找 SB 和 BB
            sb_pos = self.dealer_position
            while True:
                sb_pos = (sb_pos + 1) % len(self.players)
                if self.players[sb_pos].is_active:
                    break

            bb_pos = sb_pos
            while True:
                bb_pos = (bb_pos + 1) % len(self.players)
                if self.players[bb_pos].is_active:
                    break
            first_actor_pos = (bb_pos + 1) % len(self.players)

        # 下小盲注
        sb_player = self.players[sb_pos]
        sb_amount = sb_player.place_bet(self.small_blind)
        self.pot += sb_amount
        self.log_action(sb_player, Action.SMALL_BLIND, sb_amount, "")

        # 下大盲注
        bb_player = self.players[bb_pos]
        bb_amount = bb_player.place_bet(self.big_blind)
        self.pot += bb_amount
        self.current_bet = self.big_blind
        self.last_full_raise = self.big_blind
        self.acted_at_bet = {}
        self.log_action(bb_player, Action.BIG_BLIND, bb_amount, "")

        if len(active_players) == 2 and (sb_player.all_in or bb_player.all_in):
            self.current_bet = max(sb_amount, bb_amount)

        # 设置当前行动玩家
        self.current_player_idx = first_actor_pos
        while True:
            if self.players[self.current_player_idx].is_active and not self.players[self.current_player_idx].all_in:
                break
            if all(p.all_in or not p.is_active for p in self.players):
                break
            self.current_player_idx = (self.current_player_idx + 1) % len(self.players)

    def next_player(self) -> Optional[Player]:
        """获取下一个应该行动的玩家"""
        active_players = [p for p in self.players if p.is_active and not p.folded and not p.all_in]
        if not active_players:
            return None

        start_idx = self.current_player_idx
        while True:
            self.current_player_idx = (self.current_player_idx + 1) % len(self.players)
            current_player = self.players[self.current_player_idx]
            if current_player.is_active and not current_player.folded and not current_player.all_in:
                return current_player
            if self.current_player_idx == start_idx:
                break
        return None

    def process_action(self, player: Player, action: Action, amount: int = 0, behavior: str = "") -> bool:
        """处理玩家行动"""
        if player.folded or not player.is_active or player.all_in:
            return False

        if action == Action.FOLD:
            player.folded = True
            self.log_action(player, action, 0, behavior)
            return True

        elif action == Action.CHECK:
            if self.current_bet > player.bet_in_round:
                return False  # 不能过牌，必须跟注或弃牌
            self.acted_at_bet[player.name] = self.current_bet
            self.log_action(player, action, 0, behavior)
            return True

        elif action == Action.CALL:
            call_amount = min(self.current_bet - player.bet_in_round, player.chips)
            if call_amount <= 0:
                return False  # 没有可跟的注

            bet_amount = player.place_bet(call_amount)
            self.pot += bet_amount
            self.acted_at_bet[player.name] = self.current_bet
            self.log_action(player, action, bet_amount, behavior)
            return True

        elif action == Action.RAISE:
            # 统一采用 Raise To（目标总注额）规范
            target_total = amount
            if target_total <= self.current_bet or not self.can_raise(player):
                return False
            additional_chips = target_total - player.bet_in_round

            # 计算最小加注目标额
            if self.current_bet == 0:
                min_raise_target = self.big_blind
            else:
                min_raise_target = max(self.big_blind, self.current_bet + self.last_full_raise)

            # 校验追加筹码必须大于0且不超过玩家剩余筹码
            if additional_chips <= 0 or additional_chips > player.chips:
                return False

            # 非全押情况下，总注额必须满足最小加注目标
            if additional_chips < player.chips and target_total < min_raise_target:
                return False

            bet_amount = player.place_bet(additional_chips)
            self.pot += bet_amount
            increment = player.bet_in_round - self.current_bet
            if increment >= self.last_full_raise:
                self.last_full_raise = increment
            self.current_bet = player.bet_in_round
            self.acted_at_bet[player.name] = self.current_bet
            self.log_action(player, action, bet_amount, behavior, raise_to=target_total)
            return True

        elif action == Action.ALL_IN:
            if player.bet_in_round + player.chips > self.current_bet and not self.can_raise(player):
                return False
            bet_amount = player.place_bet(player.chips)
            self.pot += bet_amount
            is_raise = player.bet_in_round > self.current_bet
            raise_to = None
            if is_raise:
                increment = player.bet_in_round - self.current_bet
                if increment >= self.last_full_raise:
                    self.last_full_raise = increment
                self.current_bet = player.bet_in_round
                raise_to = player.bet_in_round
            self.acted_at_bet[player.name] = self.current_bet
            self.log_action(player, action, bet_amount, behavior, raise_to=raise_to)
            return True

        return False

    def can_raise(self, player):
        has_actionable_opponent = any(
            p is not player and p.is_active and not p.folded and not p.all_in and p.chips > 0
            for p in self.players
        )
        if not has_actionable_opponent:
            return False
        previous = self.acted_at_bet.get(player.name)
        return previous is None or previous == 0 or self.current_bet - previous >= self.last_full_raise

    def log_action(self, player: Player, action: Action, amount: int = 0, behavior: str = "", raise_to: Optional[int] = None):
        """记录玩家行动"""
        gameAction = GameAction(
            hand_number=self.hand_number,
            stage=self.stage,
            player_name=player.name,
            action=action,
            amount=amount,
            pot=self.pot,
            player_chips=player.chips,
            behavior=behavior,
            raise_to=raise_to
        )
        self.action_history.append(gameAction)

        # 添加玩家行动到游戏日志
        action_record = {
            "type": 3,
            "hand_number": self.hand_number,
            "stage": self.stage.value,
            "player_name": player.name,
            "action": action.value,
            "amount": amount,
            "pot": self.pot,
            "player_chips": player.chips,
            "behavior": behavior
        }
        if raise_to is not None:
            action_record["raise_to"] = raise_to
        self.game_log.append(action_record)

    def is_round_complete(self) -> bool:
        """检查当前回合是否结束"""
        if self.stage == GameStage.SHOWDOWN:
            return True
        active_players = [p for p in self.players if p.is_active and not p.folded]
        if len(active_players) <= 1:
            return True  # 只剩一个玩家，回合结束

        # 检查未全押的玩家数量
        non_all_in_players = [p for p in active_players if not p.all_in]
        
        max_amount = 0
        for p in active_players:
            max_amount = max(max_amount, p.bet_in_round)
            
        # 如果未全押玩家数量 <= 1，只需要检查该玩家是否已经跟注到最高下注额
        # 在1v1游戏中，如果有一人全押，另一人跟注后，剩余的街道就不需要再行动了
        if len(non_all_in_players) <= 1:
            if non_all_in_players:
                if non_all_in_players[0].bet_in_round < max_amount:
                    return False
            return True

        # 检查是否所有未弃牌且未全押的玩家都已经行动过
        current_hand_actions = []
        for action in reversed(self.action_history):
            if action.hand_number < self.hand_number:
                break  # history is chronological; earlier hands cannot matter
            if (action.hand_number == self.hand_number and action.stage == self.stage
                    and action.action not in (Action.SMALL_BLIND, Action.BIG_BLIND)):
                current_hand_actions.append(action)
        acted_players = set(action.player_name for action in current_hand_actions)
        
        for player in non_all_in_players:
            if player.name not in acted_players:
                return False  # 存在未行动的玩家，回合未结束

        # 检查所有玩家的下注情况
        bet_amounts = set()
        for player in non_all_in_players:
            bet_amounts.add(player.bet_in_round)
            if player.bet_in_round < max_amount:
                return False

        return len(bet_amounts) <= 1  # 如果所有非全押玩家下注相等，回合结束

    def move_to_next_stage(self):
        """进入下一个游戏阶段"""
        # 重置玩家当前回合下注
        for player in self.players:
            player.bet_in_round = 0
        self.current_bet = 0
        self.last_full_raise = self.big_blind
        self.acted_at_bet = {}

        # 根据当前阶段进入下一阶段
        if self.stage == GameStage.PREFLOP:
            self.stage = GameStage.FLOP
            self.deal_community_cards(3)  # 发放3张翻牌
            # 记录翻牌阶段
            self.game_log.append({
                "type": 2,
                "stage": self.stage.value,
                "community_cards": [str(card) for card in self.community_cards]
            })
        elif self.stage == GameStage.FLOP:
            self.stage = GameStage.TURN
            self.deal_community_cards(1)  # 发放1张转牌
            # 记录转牌阶段
            self.game_log.append({
                "type": 2,
                "stage": self.stage.value,
                "community_cards": [str(card) for card in self.community_cards]
            })
        elif self.stage == GameStage.TURN:
            self.stage = GameStage.RIVER
            self.deal_community_cards(1)  # 发放1张河牌
            # 记录河牌阶段
            self.game_log.append({
                "type": 2,
                "stage": self.stage.value,
                "community_cards": [str(card) for card in self.community_cards]
            })
        elif self.stage == GameStage.RIVER:
            self.stage = GameStage.SHOWDOWN
            self.showdown()  # 进行摊牌

        # 设置行动顺序，从庄家后第一个玩家开始
        if len(self.players) > 0:
            start_idx = (self.dealer_position + 1) % len(self.players)
            self.current_player_idx = start_idx
            for offset in range(len(self.players)):
                idx = (start_idx + offset) % len(self.players)
                candidate = self.players[idx]
                if candidate.is_active and not candidate.folded and not candidate.all_in:
                    self.current_player_idx = idx
                    break

    def evaluate_hand(self, player: Player) -> Tuple[HandRank, List[int]]:
        """评估玩家的最佳牌型"""
        rank, _, _, values = self.evaluate_player_best_five(player)
        return rank, values

    def evaluate_player_best_five(self, player: Player) -> Tuple[HandRank, List[Card], str, List[int]]:
        """
        从玩家手牌和公共牌中，评估并返回最佳的5张Card对象组合及文字描述。
        返回: (HandRank, List[Card], 描述字符串, 比较权重数值列表)
        """
        all_cards = player.hand + self.community_cards
        if len(all_cards) <= 5:
            rank, values = self.find_best_hand(all_cards)
            desc = self.describe_hand(rank, values)
            return (rank, all_cards, desc, values)

        best_rank = None
        best_values = None
        best_combo = None

        for combo in itertools.combinations(all_cards, 5):
            combo_list = list(combo)
            rank, values = self.find_best_hand(combo_list)
            if best_rank is None or self.compare_hands((rank, values), (best_rank, best_values)) > 0:
                best_rank = rank
                best_values = values
                best_combo = combo_list

        desc = self.describe_hand(best_rank, best_values)
        return (best_rank, best_combo or all_cards[:5], desc, best_values)

    def describe_hand(self, rank: HandRank, values: List[int]) -> str:
        """生成详细清晰的成牌与踢脚牌描述"""
        rank_names = {
            14: "Ace", 13: "King", 12: "Queen", 11: "Jack", 10: "10",
            9: "9", 8: "8", 7: "7", 6: "6", 5: "5", 4: "4", 3: "3", 2: "2"
        }
        rank_plurals = {
            14: "Aces", 13: "Kings", 12: "Queens", 11: "Jacks", 10: "Tens",
            9: "9s", 8: "8s", 7: "7s", 6: "6s", 5: "5s", 4: "4s", 3: "3s", 2: "2s"
        }

        if rank == HandRank.ROYAL_FLUSH:
            return "Royal Flush"
        elif rank == HandRank.STRAIGHT_FLUSH:
            r0 = rank_names.get(values[0], str(values[0])) if values else ""
            return f"{r0}-High Straight Flush"
        elif rank == HandRank.FOUR_OF_A_KIND:
            quad = values[0] if len(values) > 0 else 0
            kicker = values[4] if len(values) > 4 else 0
            p_quad = rank_plurals.get(quad, str(quad))
            r_kicker = rank_names.get(kicker, str(kicker))
            kicker_str = f" with {r_kicker} kicker" if kicker else ""
            return f"Four of a Kind, {p_quad}{kicker_str}"
        elif rank == HandRank.FULL_HOUSE:
            trip = values[0] if len(values) > 0 else 0
            pair = values[3] if len(values) > 3 else (values[1] if len(values) > 1 else 0)
            p_trip = rank_plurals.get(trip, str(trip))
            p_pair = rank_plurals.get(pair, str(pair))
            return f"Full House, {p_trip} full of {p_pair}"
        elif rank == HandRank.FLUSH:
            r0 = rank_names.get(values[0], str(values[0])) if values else ""
            return f"Flush, {r0} High ({', '.join(rank_names.get(v, str(v)) for v in values)})"
        elif rank == HandRank.STRAIGHT:
            r0 = rank_names.get(values[0], str(values[0])) if values else ""
            return f"Straight, {r0} High"
        elif rank == HandRank.THREE_OF_A_KIND:
            trip = values[0] if len(values) > 0 else 0
            kicker = values[3] if len(values) > 3 else 0
            p_trip = rank_plurals.get(trip, str(trip))
            r_kicker = rank_names.get(kicker, str(kicker))
            kicker_str = f" with {', '.join(rank_names.get(v, str(v)) for v in values[3:])} kickers" if kicker else ""
            return f"Three of a Kind, {p_trip}{kicker_str}"
        elif rank == HandRank.TWO_PAIR:
            p1 = values[0] if len(values) > 0 else 0
            p2 = values[2] if len(values) > 2 else 0
            kicker = values[4] if len(values) > 4 else 0
            p_pair1 = rank_plurals.get(p1, str(p1))
            p_pair2 = rank_plurals.get(p2, str(p2))
            r_kicker = rank_names.get(kicker, str(kicker))
            kicker_str = f" ({r_kicker} kicker)" if kicker else ""
            return f"Two Pair, {p_pair1} and {p_pair2}{kicker_str}"
        elif rank == HandRank.ONE_PAIR:
            pair = values[0] if len(values) > 0 else 0
            kicker = values[2] if len(values) > 2 else 0
            p_pair = rank_plurals.get(pair, str(pair))
            r_kicker = rank_names.get(kicker, str(kicker))
            kicker_str = f" ({r_kicker} kicker)" if kicker else ""
            return f"Pair of {p_pair} ({', '.join(rank_names.get(v, str(v)) for v in values[2:])} kickers)"
        elif rank == HandRank.HIGH_CARD:
            r0 = rank_names.get(values[0], str(values[0])) if len(values) > 0 else ""
            r1 = rank_names.get(values[1], str(values[1])) if len(values) > 1 else ""
            kicker_str = f" ({r1} kicker)" if r1 else ""
            return f"High Card {r0} ({', '.join(rank_names.get(v, str(v)) for v in values[1:])} kickers)"
        return rank.name

    def describe_hand_zh(self, rank: HandRank, values: List[int]) -> str:
        """生成准确地道的中文成牌与踢脚描述"""
        card_names = {
            14: "A", 13: "K", 12: "Q", 11: "J", 10: "10",
            9: "9", 8: "8", 7: "7", 6: "6", 5: "5", 4: "4", 3: "3", 2: "2"
        }
        if rank == HandRank.ROYAL_FLUSH:
            return "皇家同花顺"
        elif rank == HandRank.STRAIGHT_FLUSH:
            r0 = card_names.get(values[0], str(values[0])) if values else ""
            return f"同花顺 ({r0}高)"
        elif rank == HandRank.FOUR_OF_A_KIND:
            quad = card_names.get(values[0], str(values[0])) if values else ""
            kicker = card_names.get(values[4], str(values[4])) if len(values) > 4 else ""
            k_str = f" (带 {kicker} 踢脚)" if kicker else ""
            return f"四条 {quad}{k_str}"
        elif rank == HandRank.FULL_HOUSE:
            trip = card_names.get(values[0], str(values[0])) if values else ""
            pair_val = values[3] if len(values) > 3 else (values[1] if len(values) > 1 else 0)
            pair = card_names.get(pair_val, str(pair_val))
            return f"葫芦 ({trip} 带 {pair})"
        elif rank == HandRank.FLUSH:
            r0 = card_names.get(values[0], str(values[0])) if values else ""
            return f"同花 ({'、'.join(card_names.get(v, str(v)) for v in values)})"
        elif rank == HandRank.STRAIGHT:
            r0 = card_names.get(values[0], str(values[0])) if values else ""
            return f"顺子 ({r0}高)"
        elif rank == HandRank.THREE_OF_A_KIND:
            trip = card_names.get(values[0], str(values[0])) if values else ""
            kicker = card_names.get(values[3], str(values[3])) if len(values) > 3 else ""
            k_str = f" (带 {kicker} 踢脚)" if kicker else ""
            return f"三条 {trip} (踢脚 {'、'.join(card_names.get(v, str(v)) for v in values[3:])})"
        elif rank == HandRank.TWO_PAIR:
            p1 = card_names.get(values[0], str(values[0])) if values else ""
            p2 = card_names.get(values[2], str(values[2])) if len(values) > 2 else ""
            kicker = card_names.get(values[4], str(values[4])) if len(values) > 4 else ""
            k_str = f" (带 {kicker} 踢脚)" if kicker else ""
            return f"两对 ({p1} 和 {p2}){k_str}"
        elif rank == HandRank.ONE_PAIR:
            pair = card_names.get(values[0], str(values[0])) if values else ""
            kicker = card_names.get(values[2], str(values[2])) if len(values) > 2 else ""
            k_str = f" (带 {kicker} 踢脚)" if kicker else ""
            return f"一对 {pair} (踢脚 {'、'.join(card_names.get(v, str(v)) for v in values[2:])})"
        elif rank == HandRank.HIGH_CARD:
            r0 = card_names.get(values[0], str(values[0])) if values else ""
            r1 = card_names.get(values[1], str(values[1])) if len(values) > 1 else ""
            k_str = f" (带 {r1} 踢脚)" if r1 else ""
            return f"高牌 {r0} (踢脚 {'、'.join(card_names.get(v, str(v)) for v in values[1:])})"
        return rank.name


    def find_best_hand(self, cards: List[Card]) -> Tuple[HandRank, List[int]]:
        """从给定的牌中找出最佳牌型"""
        # 检查是否有皇家同花顺
        royal_flush = self.check_royal_flush(cards)
        if royal_flush:
            return (HandRank.ROYAL_FLUSH, royal_flush)

        # 检查是否有同花顺
        straight_flush = self.check_straight_flush(cards)
        if straight_flush:
            return (HandRank.STRAIGHT_FLUSH, straight_flush)

        # 检查是否有四条
        four_of_a_kind = self.check_four_of_a_kind(cards)
        if four_of_a_kind:
            return (HandRank.FOUR_OF_A_KIND, four_of_a_kind)

        # 检查是否有葫芦
        full_house = self.check_full_house(cards)
        if full_house:
            return (HandRank.FULL_HOUSE, full_house)

        # 检查是否有同花
        flush = self.check_flush(cards)
        if flush:
            return (HandRank.FLUSH, flush)

        # 检查是否有顺子
        straight = self.check_straight(cards)
        if straight:
            return (HandRank.STRAIGHT, straight)

        # 检查是否有三条
        three_of_a_kind = self.check_three_of_a_kind(cards)
        if three_of_a_kind:
            return (HandRank.THREE_OF_A_KIND, three_of_a_kind)

        # 检查是否有两对
        two_pair = self.check_two_pair(cards)
        if two_pair:
            return (HandRank.TWO_PAIR, two_pair)

        # 检查是否有一对
        one_pair = self.check_one_pair(cards)
        if one_pair:
            return (HandRank.ONE_PAIR, one_pair)

        # 高牌
        high_card = self.check_high_card(cards)
        return (HandRank.HIGH_CARD, high_card)

    def check_royal_flush(self, cards: List[Card]) -> List[int]:
        """检查是否有皇家同花顺"""
        for suit in Suit:
            suit_cards = [card for card in cards if card.suit == suit]
            if len(suit_cards) >= 5:
                values = [card.value for card in suit_cards]
                if all(v in values for v in [10, 11, 12, 13, 14]):
                    return [14, 13, 12, 11, 10]  # A, K, Q, J, 10
        return []

    def check_straight_flush(self, cards: List[Card]) -> List[int]:
        """检查是否有同花顺（优先从高到低扫描常规同花顺，最后检查A-5）"""
        for suit in Suit:
            suit_cards = [card for card in cards if card.suit == suit]
            if len(suit_cards) >= 5:
                values = sorted(set(card.value for card in suit_cards), reverse=True)

                # 1. 优先扫描常规同花顺 (高到低)
                for i in range(len(values) - 4):
                    if values[i] - values[i + 4] == 4:
                        return values[i:i + 5]

                # 2. 兜底检查 A-2-3-4-5 轮转同花顺 (5高)
                if 14 in values and {2, 3, 4, 5}.issubset(values):
                    return [5, 4, 3, 2, 1]
        return []

    def check_four_of_a_kind(self, cards: List[Card]) -> List[int]:
        """检查是否有四条"""
        value_count = {}
        for card in cards:
            value_count[card.value] = value_count.get(card.value, 0) + 1

        quads = [v for v, count in value_count.items() if count == 4]
        if quads:
            quad = max(quads)
            kickers = [v for v in value_count.keys() if v != quad]
            kickers.sort(reverse=True)
            return [quad] * 4 + [kickers[0] if kickers else 0]
        return []

    def check_full_house(self, cards: List[Card]) -> List[int]:
        """检查是否有葫芦"""
        value_count = {}
        for card in cards:
            value_count[card.value] = value_count.get(card.value, 0) + 1

        trips = [v for v, count in value_count.items() if count >= 3]
        pairs = [v for v, count in value_count.items() if count >= 2]

        if trips and pairs:
            best_trip = max(trips)
            pairs = [p for p in pairs if p != best_trip]
            if pairs:
                best_pair = max(pairs)
                return [best_trip] * 3 + [best_pair] * 2
            elif len([v for v, count in value_count.items() if count >= 3 and v != best_trip]) > 0:
                second_trip = max([v for v, count in value_count.items() if count >= 3 and v != best_trip])
                return [best_trip] * 3 + [second_trip] * 2
        return []

    def check_flush(self, cards: List[Card]) -> List[int]:
        """检查是否有同花"""
        for suit in Suit:
            suit_cards = [card for card in cards if card.suit == suit]
            if len(suit_cards) >= 5:
                values = sorted([card.value for card in suit_cards], reverse=True)
                return values[:5]
        return []

    def check_straight(self, cards: List[Card]) -> List[int]:
        """检查是否有顺子（优先从高到低扫描常规顺子，最后检查A-5）"""
        values = sorted(set(card.value for card in cards), reverse=True)
        if len(values) < 5:
            return []

        # 1. 优先扫描常规顺子 (高到低)
        for i in range(len(values) - 4):
            if values[i] - values[i + 4] == 4:
                return values[i:i + 5]

        # 2. 兜底检查 A-2-3-4-5 轮转顺子 (5高顺子)
        if 14 in values and {2, 3, 4, 5}.issubset(values):
            return [5, 4, 3, 2, 1]

        return []

    def check_three_of_a_kind(self, cards: List[Card]) -> List[int]:
        """检查是否有三条"""
        value_count = {}
        for card in cards:
            value_count[card.value] = value_count.get(card.value, 0) + 1

        trips = [v for v, count in value_count.items() if count == 3]
        if trips:
            trip = max(trips)
            kickers = [v for v in value_count.keys() if v != trip]
            kickers.sort(reverse=True)
            return [trip] * 3 + kickers[:2]
        return []

    def check_two_pair(self, cards: List[Card]) -> List[int]:
        """检查是否有两对"""
        value_count = {}
        for card in cards:
            value_count[card.value] = value_count.get(card.value, 0) + 1

        pairs = [v for v, count in value_count.items() if count == 2]
        if len(pairs) >= 2:
            pairs.sort(reverse=True)
            top_pairs = pairs[:2]
            kickers = [v for v in value_count.keys() if v not in top_pairs]
            kickers.sort(reverse=True)
            return [top_pairs[0]] * 2 + [top_pairs[1]] * 2 + [kickers[0] if kickers else 0]
        return []

    def check_one_pair(self, cards: List[Card]) -> List[int]:
        """检查是否有一对"""
        value_count = {}
        for card in cards:
            value_count[card.value] = value_count.get(card.value, 0) + 1

        pairs = [v for v, count in value_count.items() if count == 2]
        if pairs:
            pair = max(pairs)
            kickers = [v for v in value_count.keys() if v != pair]
            kickers.sort(reverse=True)
            return [pair] * 2 + kickers[:3]
        return []

    def check_high_card(self, cards: List[Card]) -> List[int]:
        """返回高牌"""
        values = sorted([card.value for card in cards], reverse=True)
        return values[:5]

    def compare_hands(self, hand1: Tuple[HandRank, List[int]], hand2: Tuple[HandRank, List[int]]) -> int:
        """比较两手牌的大小，返回1表示hand1大，-1表示hand2大，0表示相等"""
        rank1, values1 = hand1
        rank2, values2 = hand2

        if rank1.value > rank2.value:
            return 1
        elif rank1.value < rank2.value:
            return -1

        # 牌型相同，比较牌值
        for v1, v2 in zip(values1, values2):
            if v1 > v2:
                return 1
            elif v1 < v2:
                return -1

        return 0  # 完全相同

    def showdown(self):
        """摊牌并确定赢家"""
        active_players = [p for p in self.players if p.is_active and not p.folded]
        if len(active_players) <= 1:
            # 只有一个玩家，直接获胜
            if active_players:
                self.award_pot([active_players[0]])
            return

        # 评估每个玩家的牌型
        player_hands = {}
        for player in active_players:
            player_hands[player.name] = self.evaluate_hand(player)

        # 找出最佳牌型的玩家
        best_players = []
        best_hand = None

        for player in active_players:
            hand = player_hands[player.name]
            if not best_hand or self.compare_hands(hand, best_hand) > 0:
                best_hand = hand
                best_players = [player]
            elif self.compare_hands(hand, best_hand) == 0:
                best_players.append(player)

        # 记录摊牌结果
        showdown_record = {
            "type": 4,
            "hand_number": self.hand_number,
            "community_cards": [str(card) for card in self.community_cards],
            "players": []
        }

        for player in active_players:
            player_record = {
                "player_name": player.name,
                "hand": [str(card) for card in player.hand],
                "hand_rank": player_hands[player.name][0].name,
                "is_winner": player in best_players
            }
            showdown_record["players"].append(player_record)

        self.game_log.append(showdown_record)

        # 分配奖池
        self.award_pot(best_players, hand_rankings=player_hands)

    def award_pot(
        self,
        winners: List[Player],
        hand_rankings: Optional[Dict[str, Tuple[HandRank, List[int]]]] = None,
    ):
        """将奖池分配给赢家（支持多人边池，按每层独立选赢家）"""
        if not winners or self.pot <= 0:
            return

        total_pot = self.pot

        # 按照玩家的总下注金额排序（从小到大）
        # 注意：需要包括所有已下注的玩家（包括弃牌的），因为他们已经投入了筹码
        all_players = [p for p in self.players if p.total_bet > 0]
        all_players.sort(key=lambda p: p.total_bet)

        # 计算主池和边池
        previous_bet = 0
        total_awards: Dict[str, int] = {player.name: 0 for player in winners}  # 记录每个获胜者获得的总筹码
        side_pots_info = []  # 记录边池信息用于日志
        refunds = {p.name: 0 for p in self.players}
        actual_winners: List[Player] = []
        non_folded_players = [p for p in self.players if p.is_active and not p.folded]

        def award_layer_winner(player: Player, amount: int):
            player.chips += amount
            total_awards[player.name] = total_awards.get(player.name, 0) + amount
            if player not in actual_winners:
                actual_winners.append(player)

        def select_layer_winners(candidates: List[Player]) -> List[Player]:
            if not candidates:
                return []

            winners_in_layer = [winner for winner in winners if winner in candidates]
            if hand_rankings:
                best_hand = None
                best_players = []
                for candidate in candidates:
                    hand = hand_rankings.get(candidate.name)
                    if hand is None:
                        hand = self.evaluate_hand(candidate)
                    if best_hand is None or self.compare_hands(hand, best_hand) > 0:
                        best_hand = hand
                        best_players = [candidate]
                    elif self.compare_hands(hand, best_hand) == 0:
                        best_players.append(candidate)
                return best_players

            if winners_in_layer:
                return winners_in_layer

            best_hand = None
            best_players = []
            for candidate in candidates:
                hand = self.evaluate_hand(candidate)
                if best_hand is None or self.compare_hands(hand, best_hand) > 0:
                    best_hand = hand
                    best_players = [candidate]
                elif self.compare_hands(hand, best_hand) == 0:
                    best_players.append(candidate)
            return best_players

        def odd_chip_priority(player: Player) -> int:
            if not self.players:
                return 0
            player_index = self.players.index(player)
            return (player_index - self.dealer_position - 1) % len(self.players)

        for level_player in all_players:
            current_bet = level_player.total_bet
            bet_diff = current_bet - previous_bet

            if bet_diff <= 0:
                continue

            # 计算当前层级的池额（边池）
            # 参与该层级池的玩家数量 = 所有下注 >= current_bet 的玩家
            contributors = [p for p in all_players if p.total_bet >= current_bet]
            current_pot = bet_diff * len(contributors)

            # 只有单一出资者的未匹配层才退款
            if len(contributors) == 1:
                sole_contributor = contributors[0]
                sole_contributor.chips += current_pot
                refunds[sole_contributor.name] += current_pot
                side_pots_info.append({
                    "pot_level": len(side_pots_info) + 1,
                    "pot_amount": current_pot,
                    "bet_threshold": current_bet,
                    "eligible_players": [sole_contributor.name],
                    "winners": [],
                    "refunded": True,
                    "award_per_winner": current_pot,
                })
                previous_bet = current_bet
                continue

            eligible_players = [p for p in contributors if p.is_active and not p.folded]
            # 该层所有出资者均已弃牌时，死钱仍按存活玩家的牌力决胜。
            winner_candidates = eligible_players or non_folded_players or contributors
            layer_winners = select_layer_winners(winner_candidates)

            award_per_winner = current_pot // len(layer_winners)
            remainder = current_pot % len(layer_winners)
            for winner in layer_winners:
                award_layer_winner(winner, award_per_winner)
            if remainder > 0:
                odd_chip_winner = min(layer_winners, key=odd_chip_priority)
                award_layer_winner(odd_chip_winner, remainder)
            else:
                odd_chip_winner = None

            pot_info = {
                "pot_level": len(side_pots_info) + 1,
                "pot_amount": current_pot,
                "bet_threshold": current_bet,
                "eligible_players": [p.name for p in (eligible_players or contributors)],
                "winners": [w.name for w in layer_winners],
                "award_per_winner": award_per_winner,
            }
            if odd_chip_winner:
                pot_info["odd_chip_winner"] = odd_chip_winner.name
            side_pots_info.append(pot_info)

            previous_bet = current_bet

        result_winners: List[Player] = []
        for winner in list(winners) + actual_winners:
            if winner not in result_winners:
                result_winners.append(winner)
        for winner in result_winners:
            total_awards.setdefault(winner.name, 0)

        # 记录奖池分配（包含边池信息）
        pot_award_record = {
            "type": 5,
            "hand_number": self.hand_number,
            "pot": total_pot,
            "side_pots": side_pots_info,
            "winners": [{
                "player_name": player.name,
                "amount": total_awards.get(player.name, 0)
            } for player in result_winners]
        }

        self.game_result_log[self.hand_number] = GameResult(
            hand_number=self.hand_number,
            pot=total_pot,
            stage=self.stage,
            community_cards=self.community_cards,
            winners=[GameWinnerInfo(
                player_name=player.name,
                amount=total_awards.get(player.name, 0),
                hand=player.hand
            ) for player in result_winners]
        )

        self.game_log.append(pot_award_record)
        self.last_settlement = {
            'hand_number': self.hand_number,
            'contested_pot': total_pot - sum(refunds.values()),
            'players': [{'player_id': p.name, 'invested': p.total_bet,
                'received': total_awards.get(p.name, 0), 'returned': refunds[p.name],
                'net_change': total_awards.get(p.name, 0) + refunds[p.name] - p.total_bet,
                'final_stack': p.chips} for p in self.players]
        }
        self.last_awarded_pot = total_pot
        self.pot = 0


    def start_new_hand(self):
        """开始新的一手牌"""
        # 移动庄家位置到下一个活跃玩家 (第1手牌保持初始庄家0，后续手牌顺时针轮转)
        if self.hand_number > 0 and len(self.players) > 0:
            current_pos = self.dealer_position
            while True:
                current_pos = (current_pos + 1) % len(self.players)
                if self.players[current_pos].is_active:
                    self.dealer_position = current_pos
                    break
        if not self.record_game_log:
            self.action_history.clear()  # online rooms only need the current hand
            self.game_result_log.clear()  # callers have already consumed the finished hand
        self.hand_number += 1

        # 重置牌桌状态
        self.pot = 0
        self.current_bet = 0
        self.last_awarded_pot = 0
        self.community_cards = []
        self.stage = GameStage.PREFLOP

        # 重置玩家状态
        for player in self.players:
            player.reset_for_new_hand()

        # 初始化牌组并洗牌
        self.initialize_deck()

        # 下盲注
        self.post_blinds()

        # 发底牌
        self.deal_hole_cards()

        # 记录新一手牌开始
        hand_start_record = {
            "type": 1,
            "hand_number": self.hand_number,
            "dealer": self.dealer_position,
            "small_blind": self.small_blind,
            "big_blind": self.big_blind,
            "players": [player.to_dict() for player in self.players]
        }
        self.game_log.append(hand_start_record)

    def save_game_log(self, filename: str):
        """保存游戏日志到文件"""
        with open(filename, 'w', encoding='utf-8') as f:
            json.dump(self.game_log, f, ensure_ascii=False, indent=2)

    def load_game_log(self, filename: str) -> bool:
        """从文件加载游戏日志"""
        try:
            with open(filename, 'r', encoding='utf-8') as f:
                self.game_log = json.load(f)
            return True
        except Exception as e:
            print(f"加载游戏日志失败: {e}")
            return False

    def replay_game(self):
        """根据游戏日志重放游戏"""
        if not self.game_log:
            print("没有游戏日志可供重放")
            return

        print("开始重放游戏...")
        for record in self.game_log:
            # 根据事件类型处理不同的记录
            event_type = record.get('type', 0)

            if event_type == 1:
                # 对局开局信息
                print(f"\n=== 新一手牌 #{record['hand_number']} ===")
                print(f"庄家位置: {record['dealer']}")
                print(f"盲注: 小盲 {record['small_blind']}, 大盲 {record['big_blind']}")
                print("玩家信息:")
                for player in record["players"]:
                    status = ""
                    if player['folded']:
                        status = "(已弃牌)"
                    elif player['all_in']:
                        status = "(全押)"
                    elif not player['is_active']:
                        status = "(出局)"
                    print(f"  {player['name']} {status}:")
                    print(f"    筹码: {player['chips']}")
                    print(f"    手牌: {', '.join(player['hand'])}")

            elif event_type == 2:
                # 系统发牌信息
                print(f"\n=== {record['stage']} 阶段 ===")
                print(f"公共牌: {', '.join(record['community_cards'])}")
                # 显示所有玩家的手牌
                print("当前玩家手牌:")
                for player in record.get("players", []):
                    status = ""
                    if player['folded']:
                        status = "(已弃牌)"
                    elif player['all_in']:
                        status = "(全押)"
                    elif not player['is_active']:
                        continue
                    print(f"  {player['name']} {status}: {', '.join(player['hand'])}")

            elif event_type == 3:
                # 玩家行动信息
                action_str = f"玩家 {record['player_name']} 选择 {record['action']}"
                if record['amount'] > 0:
                    action_str += f", 金额: {record['amount']}"
                print(action_str)
                if record['behavior']:
                    print(f"表现: {record['behavior']}")
                print(f"底池: {record['pot']}")
                print(f"剩余筹码: {record['player_chips']}")
                # 显示该玩家的手牌
                if 'hand' in record:
                    print(f"手牌: {', '.join(record['hand'])}")

            elif event_type == 4:
                # 摊牌信息
                print("\n=== 摊牌阶段 ===")
                print(f"公共牌: {', '.join(record['community_cards'])}")
                for player in record["players"]:
                    winner_mark = "(赢家)" if player.get("is_winner", False) else ""
                    status = ""
                    if player.get('folded', False):
                        status = "(已弃牌)"
                    elif player.get('all_in', False):
                        status = "(全押)"
                    print(f"\n玩家 {player['player_name']} {winner_mark} {status}")
                    print(f"手牌: {', '.join(player['hand'])}")
                    print(f"牌型: {player['hand_rank']}")

            # 暂停一下，便于观察
            input("按Enter键继续...")
