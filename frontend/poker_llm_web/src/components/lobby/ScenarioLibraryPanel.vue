<template>
  <article class="library-panel" aria-labelledby="scenario-library-title">
    <header v-if="view !== 'session'" class="library-header">
      <div>
        <span class="section-kicker">{{ isZh ? '综合练习' : 'Short Practice' }}</span>
        <h3 id="scenario-library-title" ref="viewHeading" tabindex="-1">
          {{ viewTitle }}
        </h3>
        <p>
          {{ isZh
            ? '先做判断，再对照来源明确的数学事实或参考基准。'
            : 'Commit to an answer first, then compare against a clearly labeled math fact or training baseline.' }}
        </p>
      </div>
      <div class="header-badges" :aria-label="isZh ? '训练包状态' : 'Library status'">
        <span>{{ isZh ? '1 个短情境包' : '1 scenario pack' }}</span>
        <span>{{ pack.version }}</span>
      </div>
    </header>

    <section v-if="view === 'overview'" class="overview" :aria-label="isZh ? '情境包概览' : 'Scenario pack overview'">
      <div class="pack-card">
        <div class="pack-heading">
          <div>
            <span class="pack-number">{{ isZh ? '情境 01 · 短情境练习' : 'Scenario 01 · Short scenario' }}</span>
            <h3>{{ isZh ? '单挑 Button 首入池' : 'HU Button First-In' }}</h3>
          </div>
          <span class="admission-badge">{{ isZh ? '可用' : 'Ready' }}</span>
        </div>

        <div class="condition-grid" :aria-label="isZh ? '场景条件' : 'Pack conditions'">
          <div><span>{{ isZh ? '赛制' : 'Format' }}</span><strong>{{ isZh ? '单挑' : 'Heads-up' }}</strong></div>
          <div><span>{{ isZh ? '位置' : 'Position' }}</span><strong>SB / Button</strong></div>
          <div><span>{{ isZh ? '筹码' : 'Stack' }}</span><strong>100 BB</strong></div>
          <div><span>{{ isZh ? '前序行动' : 'Prior action' }}</span><strong>{{ isZh ? '无人入池' : 'Unopened' }}</strong></div>
          <div><span>{{ isZh ? '开池尺度' : 'Open size' }}</span><strong>2.5 BB</strong></div>
          <div><span>{{ isZh ? '抽水假设' : 'Rake' }}</span><strong>{{ isZh ? '未知' : 'Unknown' }}</strong></div>
        </div>

        <div class="evidence-row">
          <span class="evidence-badge">{{ isZh ? 'L3 · 版本化参考基准' : 'L3 · Versioned training baseline' }}</span>
          <strong>{{ isZh ? '内部启发式快照' : 'Internal heuristic snapshot' }}</strong>
          <span>{{ isZh ? '未经 Solver 校准' : 'Not solver-calibrated' }}</span>
        </div>

        <aside class="scope-warning">
          <strong>{{ isZh ? '单一明确翻前场景' : 'One defined preflop spot' }}</strong>
          <p>
            {{ isZh
              ? `包含 ${pack.scenarios.length} 个起手牌类别，仅适用于上述单挑翻前场景。`
              : `${pack.scenarios.length} hand classes scoped to this one defined preflop spot.` }}
          </p>
          <p>
            {{ isZh
              ? '不适用于多人局（6-max）、锦标赛（MTT）、大盲防守或不同筹码/抽水/开池尺度。'
              : 'Not applicable to 6-max, MTT, BB defend, or different stack, rake, ante, or open-size assumptions.' }}
          </p>
        </aside>

        <div class="pack-footer">
          <div>
            <span>{{ isZh ? '数据来源' : 'Source' }}</span>
            <strong>{{ pack.source.toolOrPublisher }} · {{ pack.source.sourceUrlOrMethod }}</strong>
          </div>
          <button type="button" class="primary-button" @click="showDetails">
            {{ isZh ? '查看情境与开始' : 'Inspect & start' }}
          </button>
        </div>
      </div>

      <p class="local-record-note">
        {{ isZh
          ? `本地已保存 ${storageRecord.observations.length} / ${maxObservations} 条练习观察。`
          : `${storageRecord.observations.length} / ${maxObservations} local observations saved.` }}
      </p>
    </section>

    <section v-else-if="view === 'details'" class="details" :aria-label="isZh ? '情境包详情' : 'Scenario pack details'">
      <button type="button" class="text-button" @click="showOverview">
        {{ isZh ? '返回情境库' : 'Back to library' }}
      </button>

      <div class="detail-grid">
        <section class="detail-card">
          <span class="detail-label">{{ isZh ? '场景条件' : 'Pack conditions' }}</span>
          <h3>{{ isZh ? pack.title.zh : pack.title.en }}</h3>
          <dl>
            <div><dt>{{ isZh ? '赛制' : 'Format' }}</dt><dd>{{ isZh ? '单挑现金局 · 2 人' : 'Heads-up cash · 2 players' }}</dd></div>
            <div><dt>{{ isZh ? 'Hero 位置' : 'Hero' }}</dt><dd>SB / Button</dd></div>
            <div><dt>{{ isZh ? '有效筹码' : 'Stack' }}</dt><dd>{{ pack.effectiveStackBB }} BB</dd></div>
            <div><dt>{{ isZh ? '前序行动' : 'Prior action' }}</dt><dd>{{ isZh ? '无人入池' : 'Unopened · no prior sequence' }}</dd></div>
            <div><dt>{{ isZh ? '开池尺度' : 'Open size' }}</dt><dd>{{ pack.openSizeBB }} BB</dd></div>
            <div><dt>{{ isZh ? '抽水假设' : 'Rake assumption' }}</dt><dd>{{ isZh ? '未知' : 'Unknown' }}</dd></div>
          </dl>
        </section>

        <section class="detail-card evidence-card">
          <span class="detail-label">{{ isZh ? '证据等级与来源' : 'Evidence & source' }}</span>
          <h3>{{ isZh ? evidence.name.zh : evidence.name.en }}</h3>
          <p>{{ isZh ? evidence.definition.zh : evidence.definition.en }}</p>
          <dl>
            <div><dt>{{ isZh ? '证据等级' : 'Evidence' }}</dt><dd>{{ evidence.id }}</dd></div>
            <div><dt>{{ isZh ? '版本' : 'Pack version' }}</dt><dd>{{ pack.version }}</dd></div>
            <div><dt>{{ isZh ? '来源类型' : 'Source type' }}</dt><dd>{{ isZh ? '内部启发式快照' : 'Internal heuristic snapshot' }}</dd></div>
            <div><dt>{{ isZh ? '发布方' : 'Publisher' }}</dt><dd>{{ pack.source.toolOrPublisher }}</dd></div>
            <div><dt>{{ isZh ? '许可' : 'License' }}</dt><dd>{{ pack.source.license }}</dd></div>
          </dl>
          <small>
            {{ isZh
              ? '内部一致且可复查，但并非 Solver 校准策略。'
              : 'Internally consistent and auditable, but not solver-calibrated.' }}
          </small>
        </section>
      </div>

      <section class="limitations-card">
        <span class="detail-label">{{ isZh ? '适用限制' : 'Limitations' }}</span>
        <ul>
          <li v-for="limitation in localizedLimitations" :key="limitation">{{ limitation }}</li>
        </ul>
      </section>

      <section class="bridge-card">
        <div>
          <span class="detail-label">{{ isZh ? '节点 2 · L1 数学事实' : 'Node 2 · L1 Math fact' }}</span>
          <h3>{{ isZh ? '独立价格概念练习' : 'Independent price exercise' }}</h3>
        </div>
        <p>
          {{ isZh
            ? '第二题是独立的底池赔率练习，并不代表上一手翻前牌局的后续发展。'
            : 'The second question is an independent pot-odds exercise, not a continuation of the preflop hand.' }}
        </p>
        <small>
          {{ isZh
            ? '如需练习完整 32 题价格目录，可在总览打开“价格计算（32 题）”。'
            : 'For the full 32-question catalog, open Price Builder (32 spots) from the overview.' }}
        </small>
      </section>

      <aside class="start-summary">
        <div>
          <strong>{{ isZh ? `本轮目标：${schedulerConfig.sessionSize} 道不重复情境` : `Target: ${schedulerConfig.sessionSize} unique scenarios` }}</strong>
          <span>{{ isZh ? `已有本地观察记录：${storageRecord.observations.length}` : `Saved observations: ${storageRecord.observations.length}` }}</span>
        </div>
        <button type="button" class="primary-button" @click="startSession">
          {{ isZh ? '开始不重复练习' : 'Start unique session' }}
        </button>
      </aside>
      <p v-if="startError" class="error-message" role="alert">{{ startError }}</p>
    </section>

    <section v-else-if="view === 'session'" class="session-view">
      <aside v-if="sessionWasShortened" class="session-notice" role="status">
        <strong>
          {{ isZh
            ? `为避免重复情境，本轮练习已缩短至 ${activeSession.items.length} 道。`
            : `Session shortened to ${activeSession.items.length} unique scenarios.` }}
        </strong>
      </aside>
      <ScenarioSession
        :session="activeSession"
        @observation="recordObservation"
        @complete="completeSession"
        @exit="exitSession"
      />
    </section>

    <section v-else class="review" :aria-label="isZh ? '本轮复盘' : 'Scenario session review'">
      <div class="review-status" :class="{ exited: sessionOutcome.exited }">
        <span class="detail-label">{{ isZh ? '本轮复盘' : 'Session review' }}</span>
        <h3>
          {{ sessionOutcome.exited
            ? (isZh ? '已提前结束本轮' : 'Session ended early')
            : (isZh ? '本轮练习完成' : 'Session complete') }}
        </h3>
        <p>
          {{ isZh
            ? `共完成 ${completedScenarioCount} / ${activeSession.items.length} 道不重复翻前情境。`
            : `Completed ${completedScenarioCount} of ${activeSession.items.length} unique preflop scenarios.` }}
        </p>
      </div>

      <div class="review-grid" :aria-label="isZh ? '结果统计' : 'Decision result counts'">
        <div><strong>{{ resultCounts.primary_alignment }}</strong><span>{{ isZh ? '主要倾向' : 'Primary alignment' }}</span></div>
        <div><strong>{{ resultCounts.acceptable_mix }}</strong><span>{{ isZh ? '混合可接受' : 'Acceptable mix' }}</span></div>
        <div><strong>{{ resultCounts.boundary_tie }}</strong><span>{{ isZh ? '并列边界' : 'Boundary tie' }}</span></div>
        <div><strong>{{ resultCounts.off_range }}</strong><span>{{ isZh ? '0% 行动' : 'Off range' }}</span></div>
        <div><strong>{{ resultCounts.math_alignment }}</strong><span>{{ isZh ? '数学一致' : 'Math aligned' }}</span></div>
        <div><strong>{{ resultCounts.math_review }}</strong><span>{{ isZh ? '数学复习' : 'Math review' }}</span></div>
      </div>

      <details class="diagnostics-disclosure">
        <summary>{{ isZh ? '查看调度诊断与技术详情' : 'Scheduling diagnostics & technical details' }}</summary>
        <section class="review-section">
          <span class="detail-label">{{ isZh ? '选题来源' : 'Selection sources' }}</span>
          <div class="source-grid">
            <div><strong>{{ sourceCounts.fresh }}</strong><span>{{ isZh ? '近期未出现' : 'Fresh' }}</span></div>
            <div><strong>{{ sourceCounts.mistake_review }}</strong><span>{{ isZh ? '错题复习' : 'Mistake review' }}</span></div>
            <div><strong>{{ sourceCounts.mistake_review_cooldown_override }}</strong><span>{{ isZh ? '错题优先' : 'Review priority' }}</span></div>
            <div><strong>{{ sourceCounts.boundary }}</strong><span>{{ isZh ? '边界情境' : 'Boundary' }}</span></div>
            <div><strong>{{ sourceCounts.cooldown_release }}</strong><span>{{ isZh ? '释放冷却' : 'Cooldown released' }}</span></div>
          </div>
        </section>

        <section class="review-section facts-section">
          <span class="detail-label">{{ isZh ? '本轮去重情况' : 'Uniqueness summary' }}</span>
          <ul>
            <li>{{ isZh ? `${uniqueScenarioCount} 个不重复情境 ID` : `${uniqueScenarioCount} unique scenario IDs` }}</li>
            <li>{{ isZh ? `${uniqueHandCount} 类不重复起手牌` : `${uniqueHandCount} unique preflop hand classes` }}</li>
            <li>{{ isZh ? `独立价格练习跳过 ${sessionOutcome.skippedBridgeCount} 次` : `${sessionOutcome.skippedBridgeCount} optional price exercises skipped` }}</li>
            <li>{{ isZh ? '当前位置仅限 SB / Button' : 'Current position pool: SB / Button only' }}</li>
          </ul>
        </section>

        <section class="review-section diagnostics-section">
          <ul v-if="diagnosticMessages.length">
            <li v-for="message in diagnosticMessages" :key="message">{{ message }}</li>
          </ul>
          <p v-else>{{ isZh ? '本轮无需调度降级。' : 'No scheduler degradation was required.' }}</p>
        </section>

        <footer class="review-footer">
          <span>Session {{ activeSession.sessionId }}</span>
          <span>Seed {{ sessionCapture.seed }}</span>
          <span>{{ isZh ? `观察记录 ${storageRecord.observations.length} / ${maxObservations}` : `Observations ${storageRecord.observations.length} / ${maxObservations}` }}</span>
        </footer>
      </details>

      <div class="review-actions">
        <button type="button" class="primary-button" @click="startSession">
          {{ isZh ? '再练一轮' : 'Start another session' }}
        </button>
        <button type="button" class="secondary-button" @click="showDetails">
          {{ isZh ? '返回训练包详情' : 'Back to pack details' }}
        </button>
      </div>
    </section>
  </article>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { isZh } from '@/i18n/locale.js'
import ScenarioSession from '@/components/lobby/ScenarioSession.vue'
import { EVIDENCE_LEVELS_BY_ID } from '@/training/scenarios/evidence-levels.js'
import { SCENARIO_01_HU_BTN_FIRST_IN_100BB_V1 } from '@/training/scenarios/scenario-library-v1.js'
import { SCENARIO_SCHEDULER_V1 } from '@/training/scenarios/scheduler-config-v1.js'
import { createScenarioSession } from '@/utils/training/scenarioScheduler.js'
import {
  SCENARIO_TRAINING_MAX_OBSERVATIONS,
  appendScenarioObservation,
  getRecentScenarioObservations,
  loadScenarioTrainingRecord
} from '@/utils/training/scenarioTrainingStorage.js'

const pack = SCENARIO_01_HU_BTN_FIRST_IN_100BB_V1
const schedulerConfig = SCENARIO_SCHEDULER_V1
const maxObservations = SCENARIO_TRAINING_MAX_OBSERVATIONS
const evidence = EVIDENCE_LEVELS_BY_ID[pack.evidenceLevel]

const LIMITATIONS_ZH = Object.freeze({
  'Not solver-calibrated': '未经 Solver 校准',
  'Not applicable to 6-max': '不适用于 6 人桌（6-max）',
  'Not applicable to MTT': '不适用于锦标赛（MTT）',
  'Not applicable to BB defend': '不适用于大盲防守（BB defend）',
  'Not applicable to different stack, rake, ante, or open-size assumptions': '不适用于不同筹码深度、抽水、前注或开池尺度假设',
  'Does not generate or represent a postflop continuation': '不生成也不代表翻后牌局的延续'
})

const localizedLimitations = computed(() => (
  isZh.value ? pack.limitations.map((item) => LIMITATIONS_ZH[item] || item) : pack.limitations
))

const view = ref('overview')
const viewHeading = ref(null)
const activeSession = ref(null)
const sessionCapture = ref(null)
const sessionObservations = ref([])
const sessionOutcome = ref({ exited: false, skippedBridgeCount: 0 })
const storageRecord = ref(loadScenarioTrainingRecord())
const startError = ref('')

const viewTitle = computed(() => {
  const titles = isZh.value
    ? {
        overview: '短情境综合练习',
        details: '情境 01 条件与证据边界',
        review: '本轮实际训练内容'
      }
    : {
        overview: 'Scenario Practice',
        details: 'Scenario 01 conditions and evidence',
        review: 'What this session actually trained'
      }
  return titles[view.value] || (isZh.value ? '短情境综合练习' : 'Scenario Practice')
})

const focusViewHeading = () => nextTick(() => viewHeading.value?.focus())

const setView = (nextView) => {
  view.value = nextView
  if (nextView !== 'session') focusViewHeading()
}

const showOverview = () => setView('overview')
const showDetails = () => {
  storageRecord.value = loadScenarioTrainingRecord()
  setView('details')
}

const startSession = () => {
  startError.value = ''
  const capturedDate = new Date()
  const captured = Object.freeze({
    seed: capturedDate.getTime(),
    now: capturedDate.toISOString(),
    packId: pack.id
  })
  const latestRecord = loadScenarioTrainingRecord()
  const observations = getRecentScenarioObservations(latestRecord, {
    limit: SCENARIO_TRAINING_MAX_OBSERVATIONS
  })

  try {
    const session = createScenarioSession({
      packId: captured.packId,
      seed: captured.seed,
      now: captured.now,
      recentObservations: observations,
      targetCount: schedulerConfig.sessionSize,
      config: schedulerConfig
    })
    if (!session.items.length) throw new Error('No unique scenarios are currently schedulable')

    storageRecord.value = latestRecord
    activeSession.value = session
    sessionCapture.value = captured
    sessionObservations.value = []
    sessionOutcome.value = { exited: false, skippedBridgeCount: 0 }
    view.value = 'session'
  } catch (error) {
    startError.value = `Unable to start this local session · 无法开始本地练习：${error.message}`
  }
}

const recordObservation = (observation) => {
  storageRecord.value = appendScenarioObservation(observation)
  sessionObservations.value.push(observation)
}

const finishSession = (payload, exited) => {
  sessionOutcome.value = {
    exited,
    skippedBridgeCount: payload?.skippedBridgeCount || 0
  }
  setView('review')
}

const completeSession = (payload) => finishSession(payload, false)
const exitSession = (payload) => finishSession(payload, true)

const resultCounts = computed(() => {
  const counts = {
    primary_alignment: 0,
    acceptable_mix: 0,
    boundary_tie: 0,
    off_range: 0,
    math_alignment: 0,
    math_review: 0
  }
  sessionObservations.value.forEach(({ evaluationResult }) => {
    if (Object.prototype.hasOwnProperty.call(counts, evaluationResult)) counts[evaluationResult] += 1
  })
  return counts
})

const sourceCounts = computed(() => {
  const counts = {
    fresh: 0,
    mistake_review: 0,
    mistake_review_cooldown_override: 0,
    boundary: 0,
    cooldown_release: 0
  }
  activeSession.value?.items.forEach(({ selectionReason }) => {
    if (selectionReason === 'fresh' || selectionReason === 'quota_reallocation_fresh') counts.fresh += 1
    else if (selectionReason === 'mistake_review' || selectionReason === 'quota_reallocation_review') counts.mistake_review += 1
    else if (selectionReason === 'mistake_review_cooldown_override') counts.mistake_review_cooldown_override += 1
    else if (selectionReason === 'boundary' || selectionReason === 'quota_reallocation_boundary') counts.boundary += 1
    else if (selectionReason === 'cooldown_release_oldest_first') counts.cooldown_release += 1
  })
  return counts
})

const completedScenarioCount = computed(() => new Set(
  sessionObservations.value
    .filter(({ nodeId }) => nodeId.endsWith(':preflop-decision'))
    .map(({ scenarioId }) => scenarioId)
).size)

const uniqueScenarioCount = computed(() => new Set(
  activeSession.value?.items.map(({ scenarioId }) => scenarioId) || []
).size)

const uniqueHandCount = computed(() => new Set(
  activeSession.value?.items.map(({ scenario }) => scenario.canonicalHand) || []
).size)

const uniquePriceQuestionCount = computed(() => new Set(
  activeSession.value?.items.map(({ scenario }) => scenario.nodes[1].truth.questionId) || []
).size)

const sessionWasShortened = computed(() => (
  activeSession.value &&
  activeSession.value.diagnostics.scheduledCount < activeSession.value.diagnostics.requestedCount
))

const diagnosticMessages = computed(() => {
  if (!activeSession.value) return []
  const diagnostics = activeSession.value.diagnostics
  const messages = []

  diagnostics.quotaShortfalls.forEach(({ category, requested, scheduledFromCategory }) => {
    messages.push(
      isZh.value
        ? `${category}：需要 ${requested} 道，可用 ${scheduledFromCategory} 道，其余名额已透明调配。`
        : `${category}: requested ${requested}, available ${scheduledFromCategory}; remaining slots were reallocated when possible.`
    )
  })
  diagnostics.cooldownOverrides.forEach(({ reason }) => {
    messages.push(reason === 'mistake_review_cooldown_override'
      ? (isZh.value ? '真实错题优先于冷却限制回到本轮。' : 'A review item returned inside the cooldown window.')
      : (isZh.value ? '已释放最久未见的冷却情境以避免重复。' : 'The longest-unseen cooled scenario was released to avoid duplicates.'))
  })
  diagnostics.diversityWarnings.forEach(({ type }) => {
    if (type.includes('positions')) {
      messages.push(isZh.value ? '当前仅包含 SB / Button 位置。' : 'Only SB / Button positions are currently available.')
    } else {
      messages.push(isZh.value ? '无法完全满足概念多样性配置。' : 'The configured concept diversity could not be fully satisfied.')
    }
  })
  if (diagnostics.fallbackReasons.includes('session_shortened_unique_scenarios_exhausted')) {
    messages.push(isZh.value ? '为避免重复情境，本轮练习已缩短。' : 'Session shortened to avoid repeating scenarios.')
  }
  if (diagnostics.fallbackReasons.includes('configured_mix_unavailable_reallocated')) {
    messages.push(isZh.value ? '缺失配额已透明调配，未重复情境 ID。' : 'Unavailable quota was reallocated without duplicating a scenario ID.')
  }
  return [...new Set(messages)]
})
</script>

<style scoped>
.library-panel {
  width: 100%;
  max-width: 1040px;
  min-width: 0;
  padding: clamp(1.2rem, 3vw, 2rem);
  color: var(--text-primary);
  background:
    radial-gradient(circle at 92% 0%, rgba(217, 173, 88, 0.13), transparent 20rem),
    linear-gradient(145deg, rgba(31, 122, 79, 0.08), transparent 52%),
    var(--bg-panel-solid);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.library-header,
.pack-heading,
.pack-footer,
.start-summary {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.section-kicker,
.detail-label,
.pack-number {
  color: var(--accent-primary);
  font-size: var(--font-size-meta);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  text-transform: uppercase;
}

.library-header h3 {
  margin-top: 0.35rem;
  font-size: clamp(1.3rem, 2.6vw, 1.75rem);
  font-weight: 700;
}

.library-header h3:focus {
  outline: none;
}

.library-header h3:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 4px;
}

.library-header p {
  max-width: 66ch;
  margin-top: 0.42rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.55;
}

.header-badges {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.35rem;
  flex-shrink: 0;
}

.header-badges span,
.admission-badge,
.evidence-badge {
  padding: 0.4rem 0.65rem;
  color: var(--accent-primary-strong);
  background: rgba(217, 173, 88, 0.08);
  border: 1px solid rgba(217, 173, 88, 0.24);
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 700;
  white-space: nowrap;
}

.overview,
.details,
.review {
  margin-top: 1rem;
}

.pack-card,
.detail-card,
.limitations-card,
.bridge-card,
.dedupe-card,
.review-section {
  min-width: 0;
  padding: clamp(1rem, 2.5vw, 1.35rem);
  background: rgba(7, 5, 4, 0.52);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
}

.pack-heading h3,
.detail-card h3,
.bridge-card h3,
.review-status h3 {
  margin-top: 0.28rem;
  color: var(--text-primary);
  font-size: clamp(1.05rem, 2vw, 1.28rem);
}

.condition-grid,
.review-grid,
.source-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
  margin-top: 0.9rem;
}

.condition-grid > div,
.review-grid > div,
.source-grid > div {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
  min-width: 0;
  padding: 0.65rem 0.72rem;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.condition-grid span,
.review-grid span,
.source-grid span {
  color: var(--text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.condition-grid strong,
.review-grid strong,
.source-grid strong {
  color: var(--text-primary);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.review-grid strong,
.source-grid strong {
  color: var(--accent-primary-strong);
  font-size: var(--text-xl);
}

.evidence-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.75rem;
  color: var(--text-secondary);
  font-size: var(--text-xs);
}

.scope-warning,
.library-limitation,
.session-notice {
  margin-top: 0.75rem;
  padding: 0.78rem 0.88rem;
  background: rgba(217, 173, 88, 0.06);
  border: 1px solid rgba(217, 173, 88, 0.24);
  border-left: 3px solid var(--accent-primary);
  border-radius: var(--radius-md);
}

.scope-warning strong,
.library-limitation strong,
.session-notice strong,
.session-notice span {
  display: block;
  color: var(--accent-primary-strong);
  font-size: var(--text-sm);
}

.scope-warning p,
.library-limitation p,
.session-notice span {
  margin-top: 0.25rem;
  color: var(--text-secondary);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.pack-footer {
  align-items: center;
  margin-top: 0.85rem;
}

.pack-footer > div,
.start-summary > div {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
  min-width: 0;
}

.pack-footer span,
.start-summary span,
.local-record-note,
.review-footer {
  color: var(--text-tertiary);
  font-size: var(--text-xs);
}

.pack-footer strong {
  color: var(--text-secondary);
  font-size: var(--text-xs);
  overflow-wrap: anywhere;
}

.local-record-note {
  margin-top: 0.65rem;
  font-family: var(--font-family-mono);
}

.text-button {
  min-height: 44px;
  padding: 0.55rem 0;
  color: var(--accent-primary-strong);
  background: transparent;
  border: 0;
  font-size: var(--text-sm);
  font-weight: 700;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 0.5rem;
}

.detail-card > p,
.limitations-card > p,
.bridge-card > p,
.bridge-card > small,
.review-status p,
.diagnostics-section > p {
  margin-top: 0.35rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.detail-card dl {
  margin-top: 0.75rem;
}

.detail-card dl > div {
  display: grid;
  grid-template-columns: minmax(90px, 0.65fr) minmax(0, 1.35fr);
  gap: 0.6rem;
  padding: 0.42rem 0;
  border-top: 1px solid var(--border-subtle);
}

.detail-card dt {
  color: var(--text-tertiary);
  font-size: var(--text-xs);
}

.detail-card dd {
  color: var(--text-secondary);
  font-size: var(--text-xs);
  overflow-wrap: anywhere;
}

.evidence-card small,
.bridge-card small {
  display: block;
  margin-top: 0.55rem;
  color: var(--accent-primary);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.limitations-card,
.bridge-card,
.dedupe-card,
.review-section {
  margin-top: 0.75rem;
}

.limitations-card ul,
.dedupe-card ul,
.review-section ul {
  margin: 0.55rem 0 0;
  padding-left: 1.1rem;
}

.limitations-card li,
.dedupe-card li,
.review-section li {
  margin-top: 0.28rem;
  color: var(--text-secondary);
  font-size: var(--text-xs);
  line-height: 1.48;
}

.bridge-card {
  border-left: 3px solid var(--success);
}

.start-summary {
  align-items: center;
  margin-top: 0.8rem;
  padding: 0.9rem;
  background: rgba(31, 122, 79, 0.08);
  border: 1px solid color-mix(in srgb, var(--success) 28%, transparent);
  border-radius: var(--radius-md);
}

.start-summary strong {
  color: var(--text-primary);
  font-size: var(--text-sm);
}

.primary-button,
.secondary-button {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.68rem 0.9rem;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 700;
  transition: filter 0.18s ease, border-color 0.18s ease;
  touch-action: manipulation;
}

.primary-button {
  color: var(--text-inverse);
  background: linear-gradient(180deg, var(--accent-primary-strong), var(--accent-primary));
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.secondary-button {
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid var(--border-subtle);
}

.primary-button:hover,
.secondary-button:hover,
.text-button:hover {
  filter: brightness(1.1);
}

.primary-button:focus-visible,
.secondary-button:focus-visible,
.text-button:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.error-message {
  margin-top: 0.5rem;
  color: var(--danger);
  font-size: var(--text-sm);
}

.session-view {
  min-width: 0;
}

.review-status {
  padding: 0.9rem 1rem;
  background: color-mix(in srgb, var(--success) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--success) 30%, transparent);
  border-radius: var(--radius-md);
}

.review-status.exited {
  background: rgba(217, 173, 88, 0.06);
  border-color: rgba(217, 173, 88, 0.24);
}

.source-grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.library-limitation {
  margin-top: 0.6rem;
}

.review-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-top: 0.8rem;
}

.review-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.35rem 0.8rem;
  margin-top: 0.8rem;
  padding-top: 0.7rem;
  border-top: 1px solid var(--border-subtle);
  font-family: var(--font-family-mono);
  overflow-wrap: anywhere;
}

@media (max-width: 760px) {
  .library-header,
  .pack-heading,
  .pack-footer,
  .start-summary {
    flex-direction: column;
    align-items: stretch;
  }

  .header-badges {
    align-items: flex-start;
  }

  .detail-grid,
  .condition-grid,
  .review-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .source-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .library-panel {
    padding: 1rem;
  }

  .detail-grid,
  .condition-grid,
  .review-grid,
  .source-grid {
    grid-template-columns: 1fr;
  }

  .review-actions,
  .review-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .primary-button,
  .secondary-button {
    width: 100%;
  }
}

.diagnostics-disclosure {
  margin-top: 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: rgba(7, 5, 4, 0.28);
  padding: 0.65rem 0.9rem;
}

.diagnostics-disclosure > summary {
  cursor: pointer;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  font-weight: 600;
  min-height: 36px;
  display: flex;
  align-items: center;
}

@media (prefers-reduced-motion: reduce) {
  .primary-button,
  .secondary-button {
    transition: none;
  }
}
</style>
