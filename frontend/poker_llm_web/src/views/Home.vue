<template>
  <div class="home-container">
    <LobbyHeader
      :currentMode="currentMode"
      @back="handleBackToSelect"
      @open-ranges="openGuideSection('start')"
      @jump-play="scrollToPlayground"
    />

    <main id="main-content" class="lobby-main">
      <!-- Layer 1: Decision training first, free play second -->
      <div v-show="currentMode === 'select'" class="home-learning-flow">
          <DecisionFrameworkIntro>
            <template #example>
              <GuidedDecisionCase />
            </template>
          </DecisionFrameworkIntro>

          <section ref="toolsSection" class="tools-section" aria-labelledby="tools-title" tabindex="-1">
            <template v-if="activeTrainingPath">
              <div
                ref="toolWorkspace"
                class="tool-workspace"
                :data-mascot-busy="activeTrainingPath ? 'true' : 'false'"
                aria-labelledby="active-tool-title"
              >
                <header class="tool-workspace-bar">
                  <button type="button" class="close-workspace" @click="closeTrainingWorkspace">
                    {{ copy.tools.back }}
                  </button>
                  <h3 id="active-tool-title" ref="activeToolHeading" class="workspace-heading" tabindex="-1">
                    {{ activeToolCopy.title }}
                  </h3>
                </header>

                <ScenarioLibraryPanel
                  v-if="activeTrainingPath === 'scenario-library'"
                />
                <TodaysDecision
                  v-else-if="activeTrainingPath === 'preflop'"
                  @open-ranges="openGuideSection('reference')"
                  @apply-mode="handleTrainingApply"
                />
                <BettingPurposeCase v-else-if="activeTrainingPath === 'betting-purpose'" />
                <DecisionLab v-else-if="activeTrainingPath === 'combos' || activeTrainingPath === 'bluff' || activeTrainingPath === 'board' || activeTrainingPath === 'position'" :key="activeTrainingPath" :kind="activeTrainingPath" />
                <RangeUpdatingDrill v-else-if="activeTrainingPath === 'range-updating'" />
                <PotOddsDecision
                  v-else-if="activeTrainingPath === 'pot-odds'"
                  @apply-mode="handleTrainingApply"
                />
              </div>
            </template>

            <template v-else>
              <div class="tools-heading">
                <div>
                  <span class="section-kicker">{{ copy.tools.kicker }}</span>
                  <h2 id="tools-title">{{ copy.tools.title }}</h2>
                </div>
                <p>{{ copy.tools.intro }}</p>
              </div>

              <div v-if="reviewOverview.totalMistakes > 0 || reviewOverview.scenarioObservationCount > 0" class="unified-review-bar" role="region" :aria-label="isZh ? '薄弱项续练' : 'Next weak-skill review'">
                <div class="unified-review-copy">
                  <span class="section-kicker">{{ isZh ? '统一复盘 · 五问进度' : 'UNIFIED REVIEW · FIVE-QUESTION PROGRESS' }}</span>
                  <p>
                    <template v-if="reviewOverview.totalMistakes > 0">
                      {{
                        isZh
                          ? `当前共有 ${reviewOverview.totalMistakes} 项待复习记录，优先维度：${dimensionLabel(reviewOverview.recommendedDimension)}（${recommendedToolTitle}）。`
                          : `${reviewOverview.totalMistakes} item(s) due for review. Weakest dimension: ${dimensionLabel(reviewOverview.recommendedDimension)} (${recommendedToolTitle}).`
                      }}
                    </template>
                    <template v-else>
                      {{
                        isZh
                          ? `已记录 ${reviewOverview.scenarioObservationCount} 条短情境观察，暂无待复习错题。`
                          : `${reviewOverview.scenarioObservationCount} scenario observation(s) saved. No mistakes due right now.`
                      }}
                    </template>
                  </p>
                </div>
                <button type="button" class="unified-review-cta" @click="openTrainingFromClick(reviewOverview.recommendedToolId, $event)">
                  {{
                    reviewOverview.totalMistakes > 0
                      ? (isZh ? '续练薄弱项' : 'Review weak spot')
                      : (isZh ? '继续练习' : 'Continue practice')
                  }}
                </button>
              </div>

              <div class="tool-filter-bar" role="tablist" :aria-label="isZh ? '筛选练习范围' : 'Filter tools'">
                <button
                  v-for="tab in toolFilterOptions"
                  :key="tab.id"
                  type="button"
                  role="tab"
                  class="tool-filter-tab"
                  :class="{ active: toolFilter === tab.id }"
                  :aria-selected="toolFilter === tab.id"
                  @click="toolFilter = tab.id"
                >
                  {{ tab.label }}
                </button>
              </div>

              <div class="tool-grid" :class="{ 'is-starter-grid': toolFilter === 'starter' }">
                <article v-for="tool in filteredToolCatalog" :key="tool.id" class="tool-card">
                  <div class="tool-card-top">
                    <div class="tool-icon" aria-hidden="true">
                      <svg v-if="tool.icon === 'layers'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
                        <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
                      </svg>
                      <svg v-else-if="tool.icon === 'grid'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
                      </svg>
                      <svg v-else-if="tool.icon === 'compass'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <circle cx="12" cy="12" r="9" />
                        <path d="m16 8-2.5 6.5L7 17l2.5-6.5L16 8Z" />
                      </svg>
                      <svg v-else-if="tool.icon === 'calc'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="M4 19V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
                        <path d="M8 7h8M8 11h2M14 11h2M8 15h2M14 15h2" />
                      </svg>
                      <svg v-else-if="tool.icon === 'pen'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                      </svg>
                      <svg v-else-if="tool.icon === 'branch'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="M4 6h7M4 12h11M4 18h7M16 4l4 4-4 4M20 8h-6M16 14l4 4-4 4M20 18h-6" />
                      </svg>
                      <svg v-else-if="tool.icon === 'cards'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="M4 4h6v8H4zM14 4h6v8h-6zM4 16h6v4H4zM14 16h6v4h-6z" />
                      </svg>
                      <svg v-else-if="tool.icon === 'trend'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="M4 18h16M6 14l4-4 4 2 5-7M15 5h4v4" />
                      </svg>
                      <svg v-else-if="tool.icon === 'board'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <rect x="3" y="4" width="7" height="15" rx="1.5" />
                        <rect x="14" y="4" width="7" height="15" rx="1.5" />
                        <path d="M6 8h1M17 8h1M10 12h4" />
                      </svg>
                      <svg v-else-if="tool.icon === 'tree'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="M12 3v6M5 15V9h14v6" />
                        <circle cx="5" cy="18" r="2" />
                        <circle cx="19" cy="18" r="2" />
                        <circle cx="12" cy="3" r="2" />
                      </svg>
                      <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                        <path d="M4 6h16M4 12h10M4 18h6M17 14l4 4-4 4" />
                      </svg>
                    </div>
                    <div class="tool-badges">
                      <span class="tool-badge">{{ toolRoleLabel(tool.role) }}</span>
                      <span v-if="reviewOverview.toolMistakes[tool.id] > 0" class="tool-badge mistake-badge">
                        {{ isZh ? `${reviewOverview.toolMistakes[tool.id]} 待复习` : `${reviewOverview.toolMistakes[tool.id]} due` }}
                      </span>
                    </div>
                  </div>
                  <span class="tool-question">{{ tool.copy.question }}</span>
                  <h3>{{ tool.copy.title }}</h3>
                  <p>{{ tool.copy.detail }}</p>
                  <button type="button" @click="handleToolAction(tool, $event)">
                    {{ tool.copy.cta }}
                  </button>
                </article>
              </div>
            </template>
          </section>

          <section ref="playgroundSection" class="playground-section" aria-labelledby="playground-title" tabindex="-1">
            <div class="playground-heading">
              <div>
                <span class="section-kicker">{{ copy.apply.kicker }}</span>
                <h2 id="playground-title">{{ copy.apply.title }}</h2>
              </div>
              <p>{{ copy.apply.intro }}</p>
            </div>

            <ModeSelector @select-mode="handleModeSelection" />

            <p class="playground-boundary">
              <span>{{ copy.apply.boundary }}</span>
              <router-link to="/about" class="playground-boundary-link">
                {{ copy.apply.boundaryLink }}
              </router-link>
            </p>
          </section>
      </div>

      <!-- Layer 2: Human vs Human / Human vs AI -->
      <div v-if="currentMode !== 'select'" ref="matchFlow" class="match-mode-flow" tabindex="-1">
          <aside
            v-if="trainingSourceContext"
            class="training-context-banner"
            :aria-label="copy.sourceContextAria"
          >
            <span>{{ copy.sourceContextLabel }}</span>
            <strong>{{ trainingSourceContext.title }}</strong>
            <p>{{ trainingSourceContext.detail }}</p>
            <small>
              {{ copy.sourceContextBoundary }}
            </small>
          </aside>

          <nav class="match-switch" :aria-label="isZh ? '切换对手类型' : 'Choose opponent'">
            <button type="button" :aria-pressed="currentMode === 'hvh'" @click="handleModeSelection('hvh')">{{ isZh ? '好友对局' : 'Friend' }}</button>
            <button type="button" :aria-pressed="currentMode === 'hva'" @click="handleModeSelection('hva')">{{ isZh ? 'AI 对局' : 'AI' }}</button>
          </nav>
          <HumanMatchPanel v-if="currentMode === 'hvh'" :prefilledRoomId="pendingInviteRoomId" />

          <!-- Layer 2B: Human vs AI -->
          <AIMatchPanel v-else />
      </div>
    </main>

    <SiteFooter v-if="currentMode === 'select'" />

    <!-- Teleportable Tactical Tool Modal -->
    <component
      :is="rangeViewerComponent"
      v-if="rangeViewerComponent"
      v-model="showRangeViewer"
      :entry-section="guideEntrySection"
      @select-training="handleGuideTrainingSelection"
    />
  </div>
</template>

<script setup>
import { ref, shallowRef, computed, nextTick, watch, onMounted, onUnmounted, defineAsyncComponent, defineComponent, h } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LobbyHeader from '@/components/lobby/LobbyHeader.vue'
import DecisionFrameworkIntro from '@/components/lobby/DecisionFrameworkIntro.vue'
import ModeSelector from '@/components/lobby/ModeSelector.vue'
import SiteFooter from '@/components/common/SiteFooter.vue'
import { POT_ODDS_CATALOG_VERSION } from '@/training/drills/pot-odds-catalog-v2.js'
import {
  FIVE_QUESTION_DIMENSIONS,
  UNIFIED_TRAINING_CATALOG,
  WORKSPACE_TRAINING_PATHS,
  getUnifiedTrainingOverview
} from '@/utils/training/unifiedTrainingHub.js'
import { onTrainingStorageUpdate } from '@/utils/training/trainingEvents.js'
import { isZh } from '@/i18n/locale.js'

const AsyncPanelLoading = defineComponent({
  name: 'AsyncPanelLoading',
  setup() {
    return () => h(
      'div',
      { class: 'async-panel-state', role: 'status', 'aria-live': 'polite' },
      isZh.value ? '正在加载面板…' : 'Loading panel…'
    )
  }
})

const AsyncPanelError = defineComponent({
  name: 'AsyncPanelError',
  setup() {
    const reload = () => window.location.reload()
    return () => h('div', { class: 'async-panel-state is-error', role: 'alert' }, [
      h(
        'p',
        null,
        isZh.value
          ? '面板加载失败，请检查网络连接或本地开发服务后重试。'
          : 'Failed to load this panel. Check your connection or dev server and retry.'
      ),
      h(
        'button',
        { type: 'button', class: 'async-panel-retry', onClick: reload },
        isZh.value ? '重新加载' : 'Reload'
      )
    ])
  }
})

function loadAsyncPanel(loader) {
  return defineAsyncComponent({
    loader,
    delay: 180,
    timeout: 15000,
    loadingComponent: AsyncPanelLoading,
    errorComponent: AsyncPanelError
  })
}

const GuidedDecisionCase = loadAsyncPanel(() => import('@/components/lobby/GuidedDecisionCase.vue'))
const HumanMatchPanel = loadAsyncPanel(() => import('@/components/lobby/HumanMatchPanel.vue'))
const AIMatchPanel = loadAsyncPanel(() => import('@/components/lobby/AIMatchPanel.vue'))
const ScenarioLibraryPanel = loadAsyncPanel(() => import('@/components/lobby/ScenarioLibraryPanel.vue'))
const TodaysDecision = loadAsyncPanel(() => import('@/components/lobby/TodaysDecision.vue'))
const BettingPurposeCase = loadAsyncPanel(() => import('@/components/lobby/BettingPurposeCase.vue'))
const DecisionLab = loadAsyncPanel(() => import('@/components/lobby/DecisionLab.vue'))
const RangeUpdatingDrill = loadAsyncPanel(() => import('@/components/lobby/RangeUpdatingDrill.vue'))
const PotOddsDecision = loadAsyncPanel(() => import('@/components/lobby/PotOddsDecision.vue'))

const showRangeViewer = ref(false)
const guideEntrySection = ref('start')
const rangeViewerComponent = shallowRef(null)
let rangeViewerLoadPromise = null
let lastToolTrigger = null
let lastGuideTrigger = null
const activeTrainingPath = ref(null)
const toolsSection = ref(null)
const toolWorkspace = ref(null)
const activeToolHeading = ref(null)
const playgroundSection = ref(null)
const matchFlow = ref(null)
const TRAINING_PATHS = WORKSPACE_TRAINING_PATHS
const GUIDE_ENTRY_SECTIONS = Object.freeze(['start', 'reference', 'explorer'])
const reviewOverview = ref(getUnifiedTrainingOverview())

const refreshReviewOverview = () => {
  reviewOverview.value = getUnifiedTrainingOverview()
}

let stopTrainingListener = null
onMounted(() => {
  refreshReviewOverview()
  stopTrainingListener = onTrainingStorageUpdate(refreshReviewOverview)
})
onUnmounted(() => {
  if (stopTrainingListener) stopTrainingListener()
  stopTrainingListener = null
})
watch(activeTrainingPath, refreshReviewOverview)

const TOOL_ROLE_LABELS = Object.freeze({
  practice: Object.freeze({ en: 'Practice', zh: '练习' }),
  reference: Object.freeze({ en: 'Reference', zh: '参考' }),
  guided: Object.freeze({ en: 'Guided case', zh: '引导案例' }),
  sandbox: Object.freeze({ en: 'Sandbox', zh: '实验台' })
})

const toolRoleLabel = (role) => (
  TOOL_ROLE_LABELS[role]?.[isZh.value ? 'zh' : 'en'] || TOOL_ROLE_LABELS.practice[isZh.value ? 'zh' : 'en']
)

const dimensionLabel = (id) => (
  FIVE_QUESTION_DIMENSIONS[id]?.[isZh.value ? 'zh' : 'en'] || id
)

const STARTER_TOOL_IDS = Object.freeze(['scenario-library', 'preflop', 'pot-odds', 'reference'])
const toolFilter = ref('starter')

const toolFilterOptions = computed(() => {
  const starterCount = STARTER_TOOL_IDS.length
  const totalCount = UNIFIED_TRAINING_CATALOG.length
  const focusedCount = totalCount - starterCount
  return isZh.value
    ? [
        { id: 'starter', label: `推荐起步 (${starterCount})` },
        { id: 'focused', label: `专项练习 (${focusedCount})` },
        { id: 'all', label: `全部 (${totalCount})` }
      ]
    : [
        { id: 'starter', label: `Start here (${starterCount})` },
        { id: 'focused', label: `Focused drills (${focusedCount})` },
        { id: 'all', label: `All (${totalCount})` }
      ]
})

const toolCatalog = computed(() => {
  const lang = isZh.value ? 'zh' : 'en'
  return UNIFIED_TRAINING_CATALOG.map((tool) => ({
    ...tool,
    copy: tool[lang]
  }))
})

const filteredToolCatalog = computed(() => {
  if (toolFilter.value === 'starter') {
    return STARTER_TOOL_IDS
      .map((id) => toolCatalog.value.find((tool) => tool.id === id))
      .filter(Boolean)
  }
  if (toolFilter.value === 'focused') {
    return toolCatalog.value.filter((tool) => !STARTER_TOOL_IDS.includes(tool.id))
  }
  return toolCatalog.value
})

const recommendedToolTitle = computed(() => {
  const lang = isZh.value ? 'zh' : 'en'
  const match = UNIFIED_TRAINING_CATALOG.find((tool) => tool.id === reviewOverview.value.recommendedToolId)
  return match ? match[lang].title : ''
})

const handleToolAction = (tool, event) => {
  if (tool.mode === 'modal') {
    openGuideSection(tool.id)
    return
  }
  openTrainingFromClick(tool.id, event)
}

const HOME_COPY = Object.freeze({
  en: Object.freeze({
    tools: Object.freeze({
      kicker: 'PRACTICE · BUILD THE HABIT',
      title: 'Start with four core exercises',
      intro: 'Start with the four recommendations below, or switch tabs to explore focused drills.',
      back: '← Back to tools'
    }),
    apply: Object.freeze({
      kicker: 'PLAY · LIVE TABLE',
      title: 'Take the five questions to a table',
      intro: 'Take the five questions to a live heads-up table with a friend or your own AI.',
      boundary: 'Free play is for live practice only—no verified training score, and AI is not the training judge.',
      boundaryLink: 'Method & limits →'
    }),
    sourceContextAria: 'Training source context',
    sourceContextLabel: 'From training',
    sourceContextBoundary: 'For your reference only. This label stays in the lobby and is not shared with the table or AI.'
  }),
  zh: Object.freeze({
    tools: Object.freeze({
      kicker: '练习 · 建立思考习惯',
      title: '从这 4 个核心练习开始',
      intro: '先挑一项最贴近当下困惑的练习；需要专项突破时可切换至上方其他分类。',
      back: '← 返回工具列表'
    }),
    apply: Object.freeze({
      kicker: '实战 · 自由对局',
      title: '把五问带到牌桌上实战',
      intro: '邀朋友单挑，或接入自己的 AI 随时练习。',
      boundary: '自由对局仅用于实战演练，不提供训练评分，AI 也不是训练裁判。',
      boundaryLink: '查看方法与边界 →'
    }),
    sourceContextAria: '训练来源信息',
    sourceContextLabel: '来自训练',
    sourceContextBoundary: '仅供参考；该提示仅显示在大厅中，不会发送给牌桌或 AI。'
  })
})

const copy = computed(() => HOME_COPY[isZh.value ? 'zh' : 'en'])

const activeToolCopy = computed(() => {
  const tool = UNIFIED_TRAINING_CATALOG.find((item) => item.id === activeTrainingPath.value)
  if (!tool) return { title: '', detail: '' }
  const localized = tool[isZh.value ? 'zh' : 'en']
  return { title: localized.title, detail: localized.workspaceDetail || localized.detail }
})

const focusTrainingWorkspace = () => {
  nextTick(() => {
    toolWorkspace.value?.scrollIntoView({ block: 'start' })
    activeToolHeading.value?.focus({ preventScroll: true })
  })
}

const activeTrigger = () => {
  const active = document.activeElement
  return active instanceof HTMLElement && active !== document.body && active !== document.documentElement
    ? active
    : null
}

const openTrainingWorkspace = (path, { focus = true, trigger = null } = {}) => {
  if (!TRAINING_PATHS.includes(path)) return
  if (trigger instanceof HTMLElement) {
    lastToolTrigger = trigger
  } else if (focus) {
    lastToolTrigger = activeTrigger() || lastToolTrigger
  }
  activeTrainingPath.value = path
  if (focus) focusTrainingWorkspace()
}

const openTrainingFromClick = (path, event) => {
  const trigger = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null
  openTrainingWorkspace(path, { trigger })
}

const loadRangeViewer = () => {
  if (!rangeViewerLoadPromise) {
    rangeViewerLoadPromise = import('@/components/tools/RangeViewerModal.vue')
      .then((module) => {
        rangeViewerComponent.value = module.default
        return module.default
      })
      .catch((error) => {
        rangeViewerLoadPromise = null
        throw error
      })
  }
  return rangeViewerLoadPromise
}

const openGuideSection = async (section) => {
  guideEntrySection.value = GUIDE_ENTRY_SECTIONS.includes(section) ? section : 'start'
  lastGuideTrigger = activeTrigger() || lastGuideTrigger
  try {
    await loadRangeViewer()
    await nextTick()
  } catch (error) {
    console.error('Failed to load range viewer', error)
    return
  }
  showRangeViewer.value = true
}

const scrollToPlayground = () => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  playgroundSection.value?.scrollIntoView({
    behavior: reducedMotion ? 'auto' : 'smooth',
    block: 'start'
  })
  playgroundSection.value?.focus({ preventScroll: true })
}

const TRAINING_SOURCE_CONTEXTS = Object.freeze({
  preflop_range: Object.freeze({
    en: Object.freeze({
      title: 'Take the preflop range reference into heads-up play',
      detail: 'Apply baseline tendencies in free play; the table result does not rescore the completed exercise.'
    }),
    zh: Object.freeze({
      title: '把翻前范围参考带入一对一对局',
      detail: '在自由对局中应用 baseline 倾向；牌桌结果不会重新评分已经完成的练习。'
    })
  }),
  pot_odds_ev: Object.freeze({
    en: Object.freeze({
      title: 'Recognize price and risk in a dynamic spot',
      detail: `Practice noticing price and uncertainty; live outcomes do not replace the fixed ${POT_ODDS_CATALOG_VERSION} feedback.`
    }),
    zh: Object.freeze({
      title: '在动态局面中识别价格与风险',
      detail: `练习识别价格与不确定性；实时结果不会取代固定 ${POT_ODDS_CATALOG_VERSION} 反馈。`
    })
  })
})

const route = useRoute()
const router = useRouter()

const validTrainingSource = (source) => (
  typeof source === 'string' && Object.prototype.hasOwnProperty.call(TRAINING_SOURCE_CONTEXTS, source)
    ? source
    : null
)

const navigateMode = (mode, source = route.query.from) => {
  const from = validTrainingSource(source) || validTrainingSource(route.query.from)
  return router.push({
    name: 'Home',
    query: {
      ...(mode === 'select' ? {} : { mode }),
      ...(from ? { from } : {})
    }
  })
}

// Prefilled room ID from ?room= invite link
const pendingInviteRoomId = ref('')

watch([() => route.query.mode, () => route.query.room, () => route.query.training], ([mode, roomParam, training], previous) => {
  // If an invite link with ?room=ID was opened, auto-switch to hvh join flow
  if (roomParam && typeof roomParam === 'string' && roomParam.trim()) {
    pendingInviteRoomId.value = roomParam.trim()
    if (mode !== 'hvh') {
      router.replace({ name: 'Home', query: { ...route.query, mode: 'hvh' } })
    }
    activeTrainingPath.value = null
    return
  }

  // Clear prefilled ID when room param is removed
  pendingInviteRoomId.value = ''

  if (mode === 'hvh' || mode === 'hva') {
    return
  }

  if (TRAINING_PATHS.includes(training)) {
    openTrainingWorkspace(training)
    return
  }

  const previousMode = Array.isArray(previous) ? previous[0] : undefined
  const returningFromMatch = previousMode === 'hvh' || previousMode === 'hva'
  if (!returningFromMatch) {
    activeTrainingPath.value = null
  }
}, { immediate: true })

const currentMode = computed(() => {
  const mode = route.query.mode
  return mode === 'hvh' || mode === 'hva' ? mode : 'select'
})

const trainingSourceContext = computed(() => {
  if (currentMode.value === 'select') return null
  const source = validTrainingSource(route.query.from)
  return source ? TRAINING_SOURCE_CONTEXTS[source][isZh.value ? 'zh' : 'en'] : null
})

const handleModeSelection = (mode) => {
  navigateMode(mode)
}

const handleTrainingApply = async ({ mode, source } = {}) => {
  if (mode !== 'hvh' && mode !== 'hva') return
  await navigateMode(mode, source)
  await nextTick()
  const focusTarget = matchFlow.value?.querySelector('.match-switch button[aria-pressed="true"]') || matchFlow.value
  focusTarget?.focus()
}

const handleBackToSelect = async () => {
  await navigateMode('select')
  await nextTick()
  const focusTarget = activeTrainingPath.value ? activeToolHeading.value : playgroundSection.value
  focusTarget?.focus()
}

const closeTrainingWorkspace = () => {
  activeTrainingPath.value = null
  refreshReviewOverview()
  if (Object.prototype.hasOwnProperty.call(route.query, 'training')) {
    const query = { ...route.query }
    delete query.training
    router.replace({ name: 'Home', query })
  }
  nextTick(() => {
    const target =
      (lastToolTrigger?.isConnected && lastToolTrigger.getClientRects().length > 0 ? lastToolTrigger : null) ||
      toolsSection.value?.querySelector('.tool-card button') ||
      toolsSection.value
    lastToolTrigger = null
    target?.focus()
  })
}

const handleGuideTrainingSelection = (training) => {
  showRangeViewer.value = false
  openTrainingWorkspace(training, { focus: false, trigger: lastGuideTrigger })
  nextTick(focusTrainingWorkspace)
}
</script>

<style scoped>
.match-mode-flow {
  scroll-margin-top: 72px;
}

.match-switch {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 4px;
  margin: 0 auto 1.25rem;
  border-radius: 14px;
  background: rgba(7, 5, 4, 0.6);
  border: 1px solid var(--hairline-border);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35);
}

.match-switch button {
  min-height: 44px;
  padding: 0 1.25rem;
  color: var(--text-tertiary);
  background: transparent;
  border: 0;
  border-radius: 10px;
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  transition: color 0.18s ease, background-color 0.18s ease, transform 0.14s var(--ease-apple);
}

.match-switch button:active {
  transform: scale(0.97);
}

.match-switch button[aria-pressed="true"] {
  color: var(--text-primary);
  background: var(--bg-panel-raised);
  box-shadow: var(--specular-top), var(--shadow-sm);
}

.match-switch button:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}
.home-container {
  width: 100%;
  margin: 0 auto;
  padding: clamp(1.25rem, 2.5vw, 2rem) clamp(1.25rem, 4vw, 3.5rem) max(5.5rem, env(safe-area-inset-bottom));
  padding-top: max(5.75rem, calc(env(safe-area-inset-top) + 4.75rem));
  font-family: var(--font-family);
  background:
    radial-gradient(circle at 50% 18%, rgba(15, 74, 50, 0.56), transparent 28rem),
    radial-gradient(circle at 16% 18%, rgba(101, 28, 32, 0.26), transparent 22rem),
    radial-gradient(circle at 84% 18%, rgba(217, 173, 88, 0.14), transparent 22rem),
    linear-gradient(180deg, rgba(0, 0, 0, 0.38), transparent 42%),
    var(--bg-app);
  color: var(--text-primary);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: clip;
  position: relative;
}

.home-container::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(217, 173, 88, 0.025) 1px, transparent 1px),
    linear-gradient(90deg, rgba(217, 173, 88, 0.022) 1px, transparent 1px);
  background-size: 64px 64px;
  mask-image: radial-gradient(circle at 50% 16%, black, transparent 78%);
  pointer-events: none;
}

.lobby-main {
  flex-grow: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
  width: 100%;
  z-index: 1;
}

.home-learning-flow {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(2.5rem, 7vw, 5rem);
}

.match-mode-flow {
  width: 100%;
  max-width: 720px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.training-context-banner {
  width: 100%;
  padding: 0.9rem 1rem;
  background: rgba(217, 173, 88, 0.06);
  border: 1px solid rgba(217, 173, 88, 0.22);
  border-radius: var(--radius-md);
}

.training-context-banner span,
.training-context-banner small {
  display: block;
  color: var(--text-tertiary);
  font-size: var(--text-xs);
}

.training-context-banner span {
  color: var(--accent-primary);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  text-transform: uppercase;
}

.training-context-banner strong {
  display: block;
  margin-top: 0.3rem;
  color: var(--text-primary);
  font-size: var(--text-base);
}

.training-context-banner p {
  margin-top: 0.25rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.training-context-banner small {
  margin-top: 0.42rem;
  line-height: 1.45;
}

.tools-section {
  width: 100%;
  max-width: 1040px;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  scroll-margin-top: 72px;
}

.tools-heading {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.4rem;
}

.tools-heading h2 {
  margin-top: 0.3rem;
  color: var(--text-primary);
  font-size: clamp(1.35rem, 2.4vw, 1.75rem);
  font-weight: 700;
  line-height: 1.25;
  text-wrap: balance;
}

.tools-heading p {
  max-width: 42rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.7;
  text-wrap: pretty;
}

.tools-heading p span {
  display: block;
  margin-top: 0.2rem;
  color: var(--text-tertiary);
}

.unified-review-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.9rem 1.05rem;
  background: rgba(217, 173, 88, 0.06);
  border: 1px solid rgba(217, 173, 88, 0.24);
  border-radius: var(--radius-lg);
}

.unified-review-copy p {
  margin-top: 0.25rem;
  color: var(--text-primary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.unified-review-cta {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0.6rem 1rem;
  color: var(--text-primary);
  background: rgba(217, 173, 88, 0.14);
  border: 1px solid rgba(217, 173, 88, 0.42);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 700;
  cursor: pointer;
}

.unified-review-cta:hover {
  border-color: var(--accent-primary);
}

.tool-card-top {
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.6rem;
}

.tool-badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.35rem;
}

.tool-badge {
  padding: 0.18rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-tertiary);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid var(--border-subtle);
}

.tool-badge.mistake-badge {
  color: var(--accent-turn);
  background: rgba(217, 173, 88, 0.12);
  border-color: rgba(217, 173, 88, 0.32);
}

.tool-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem;
  grid-auto-rows: 1fr;
}

.tool-grid.is-starter-grid {
  gap: 1rem;
}

.tool-filter-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 4px;
  border-radius: 14px;
  background: rgba(7, 5, 4, 0.6);
  border: 1px solid var(--hairline-border);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35);
  width: fit-content;
  max-width: 100%;
  flex-wrap: wrap;
}

.tool-filter-tab {
  min-height: 40px;
  padding: 0 0.95rem;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-tertiary);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

.tool-filter-tab.active {
  color: var(--text-primary);
  background: var(--bg-panel-raised);
  box-shadow: var(--specular-top), var(--shadow-sm);
}

.tool-card {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: clamp(1rem, 2.4vw, 1.4rem);
  background:
    linear-gradient(145deg, rgba(217, 173, 88, 0.055), transparent 52%),
    var(--material-panel);
  border: 1px solid var(--hairline-border);
  border-radius: 20px;
  box-shadow: var(--specular-top), var(--shadow-sm);
  transition: transform 0.16s var(--ease-apple), border-color 0.2s ease, background-color 0.2s ease;
}

.tool-icon {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-primary-strong);
  background: rgba(217, 173, 88, 0.07);
  border: 1px solid rgba(217, 173, 88, 0.2);
  border-radius: 12px;
}

.tool-icon svg {
  width: 21px;
  height: 21px;
}

.tool-question {
  margin-top: 0.85rem;
  min-height: 3.1em;
  line-height: 1.55;
  color: var(--accent-primary);
  font-size: var(--text-sm);
  font-weight: 700;
}

.tool-card h3 {
  margin-top: 0.3rem;
  color: var(--text-primary);
  font-size: var(--text-base);
  font-weight: 700;
  line-height: 1.4;
  min-height: 2.8em;
}

.tool-card p {
  margin-top: 0.45rem;
  margin-bottom: 1.2rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.65;
}

.tool-card button,
.close-workspace {
  min-height: 44px;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 700;
  transition: transform 0.18s ease, border-color 0.18s ease, color 0.18s ease;
}

.tool-card button {
  width: 100%;
  margin-top: auto;
  padding: 0.68rem 0.8rem;
  text-align: left;
}

.tool-card button { display: flex; align-items: center; justify-content: space-between; gap: .75rem; font-size: var(--text-sm); }
.tool-card button::after { content: '→'; flex-shrink: 0; color: var(--accent-primary); }

.tool-card button:active:not(:disabled),
.close-workspace:active:not(:disabled) {
  transform: scale(0.985);
}

@media (hover: hover) and (pointer: fine) {
  .tool-card:hover {
    border-color: var(--border-strong);
    background-color: rgba(255, 255, 255, 0.042);
  }
  .tool-card button:hover,
  .close-workspace:hover {
    color: var(--text-primary);
    border-color: var(--border-strong);
    background: rgba(255, 255, 255, 0.06);
  }
}

.tool-card button:focus-visible,
.close-workspace:focus-visible,
.tool-workspace-header h3:focus-visible,
.tools-section:focus-visible,
.playground-section:focus-visible,
.match-mode-flow:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 4px;
  border-radius: var(--radius-sm);
}

.tool-workspace {
  scroll-margin-top: 72px;
}

.tool-workspace-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
  padding-bottom: 0.9rem;
  margin-bottom: 1.1rem;
  border-bottom: 1px solid var(--hairline-border);
}

.tool-workspace-bar h3 {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--text-base);
  font-weight: 600;
}

.tool-workspace-bar h3:focus {
  outline: none;
}

.tool-workspace-bar h3:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 4px;
  border-radius: var(--radius-sm);
}

.close-workspace {
  flex-shrink: 0;
  padding: 0.55rem 0.95rem;
  cursor: pointer;
}

.playground-boundary {
  margin-top: 1.1rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
  font-size: var(--text-xs);
  line-height: 1.55;
  color: var(--text-tertiary);
  padding: 0 0.2rem;
}

.playground-boundary-link {
  color: var(--accent-primary-strong);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.playground-boundary-link:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 3px;
  border-radius: 4px;
}

@media (hover: hover) {
  .playground-boundary-link:hover {
    text-decoration: underline;
  }
}

.playground-section {
  width: 100%;
  max-width: 920px;
  padding-bottom: clamp(1rem, 3vw, 2rem);
  scroll-margin-top: 72px;
}

.playground-heading {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.4rem;
  margin-bottom: 1.2rem;
}

.section-kicker {
  color: var(--accent-primary);
  font-size: var(--font-size-meta);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: var(--tracking-caps);
}

.playground-heading h2 {
  margin-top: 0.3rem;
  color: var(--text-primary);
  font-size: clamp(1.35rem, 2.4vw, 1.75rem);
  font-weight: 700;
  line-height: 1.25;
  text-wrap: balance;
}

.playground-heading p {
  max-width: 42rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.7;
  text-wrap: pretty;
}

@media (max-width: 700px) {
  .unified-review-bar {
    align-items: stretch;
    flex-direction: column;
  }

  .tool-grid {
    grid-template-columns: 1fr;
    grid-auto-rows: auto;
  }

  .tool-question, .tool-card h3 { min-height: 0; }

  .tool-workspace-bar {
    align-items: flex-start;
  }
}

@media (max-width: 520px) {
  .tool-card,
  .tool-workspace {
    min-width: 0;
  }
}

:deep(.async-panel-state) {
  width: 100%;
  max-width: 520px;
  margin: 1rem auto;
  padding: 1.5rem 1.25rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
  text-align: center;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.55;
  background: var(--material-panel);
  border: 1px solid var(--hairline-border);
  border-radius: 16px;
  box-shadow: var(--specular-top);
}

:deep(.async-panel-state.is-error) {
  border-color: rgba(241, 199, 106, 0.3);
}

:deep(.async-panel-state p) {
  margin: 0;
}

:deep(.async-panel-retry) {
  min-height: 44px;
  padding: 0 1.2rem;
  border-radius: var(--radius-pill);
  border: 1px solid rgba(217, 173, 88, 0.45);
  background: rgba(217, 173, 88, 0.14);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.18s ease, background-color 0.18s ease, transform 0.14s var(--ease-apple);
}

:deep(.async-panel-retry:active) {
  transform: scale(0.97);
}

@media (hover: hover) {
  :deep(.async-panel-retry:hover) {
    border-color: var(--accent-primary);
    background: rgba(217, 173, 88, 0.22);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tool-card button,
  .close-workspace,
  :deep(.async-panel-retry) {
    transition: none;
  }

  .tool-card button:hover,
  .close-workspace:hover {
    transform: none;
  }
}
</style>
