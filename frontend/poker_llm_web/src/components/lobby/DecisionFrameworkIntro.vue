<template>
  <section class="framework-intro" aria-labelledby="decision-framework-title">
    <header class="framework-header">
      <div>
        <span class="section-kicker">{{ copy.kicker }}</span>
        <h2 id="decision-framework-title">{{ copy.title }}</h2>
      </div>
      <p>{{ copy.intro }}</p>
    </header>

    <ol class="framework-flow" :aria-label="copy.flowLabel">
      <li v-for="(step, index) in steps" :id="step.id" :key="step.id" class="framework-step">
        <div class="step-head">
          <div class="step-marker" aria-hidden="true">
            <span>{{ String(index + 1).padStart(2, '0') }}</span>
          </div>
          <span class="step-name">{{ step.name }}</span>
        </div>
        <div class="step-copy">
          <h3>{{ step.question }}</h3>
          <p>{{ step.detail }}</p>
        </div>
      </li>
    </ol>

    <p class="framework-note">
      <strong translate="no">Hand → Context → Range → Price → Risk → Decision</strong>
      <span>{{ copy.note }}</span>
    </p>

    <slot name="example" />
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { isZh } from '@/i18n/locale.js'

const COPY = Object.freeze({
  en: Object.freeze({
    kicker: 'LEARN · THE FIVE QUESTIONS',
    title: 'One decision, five connected questions',
    intro: 'Follow the same order before every decision. This is one thinking process—not five separate courses.',
    flowLabel: 'Hand, Context, Range, Price, Risk decision process',
    note: 'Separate what is known, assumed, and uncertain before looking for a reference.',
    steps: Object.freeze([
      { id: 'hand', name: 'Hand', question: 'What do I have?', detail: 'Start with made value, improvement paths, blockers, and postflop playability.' },
      { id: 'context', name: 'Context', question: 'What spot am I in?', detail: 'Confirm position, effective stack, pot state, and prior action.' },
      { id: 'range', name: 'Range', question: 'What could we each have?', detail: 'Think in combinations and frequencies, not only whether one hand feels strong.' },
      { id: 'price', name: 'Price', question: 'What does this price require?', detail: 'Build the final pot, then identify the threshold for investing more.' },
      { id: 'risk', name: 'Risk', question: 'What could distort the decision?', detail: 'Check missing information, dirty outs, rake, future investment, and result bias.' }
    ])
  }),
  zh: Object.freeze({
    kicker: '学习 · 五问流程',
    title: '一个决定，五个相连的问题',
    intro: '每次决定前按同一顺序思考。这是一个连续流程，不是五门独立课程。',
    flowLabel: '手牌、局面、范围、价格、风险决策流程',
    note: '先把已知、假设与不确定性分开，再寻找参考答案。',
    steps: Object.freeze([
      { id: 'hand', name: '手牌', question: '我拿到什么？', detail: '先看当前牌力、听牌潜力与阻断牌。' },
      { id: 'context', name: '局面', question: '我处于什么局面？', detail: '确认位置、有效筹码、底池与前序行动。' },
      { id: 'range', name: '范围', question: '双方可能有什么？', detail: '用组合与频率思考，不只看单手牌强弱。' },
      { id: 'price', name: '价格', question: '这个价格要求什么？', detail: '先算最终底池，再看继续投入的门槛。' },
      { id: 'risk', name: '风险', question: '哪些因素会干扰判断？', detail: '检查信息缺口、脏\u00A0outs、抽水与结果偏差。' }
    ])
  })
})

const copy = computed(() => isZh.value ? COPY.zh : COPY.en)
const steps = computed(() => copy.value.steps)
</script>

<style scoped>
.framework-intro {
  width: 100%;
  max-width: 1040px;
  padding: clamp(1.1rem, 3vw, 1.65rem);
  background:
    linear-gradient(145deg, rgba(31, 122, 79, 0.09), transparent 48%),
    rgba(255, 255, 255, 0.025);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-md);
}

.framework-header {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
}

.section-kicker {
  color: var(--accent-primary);
  font-size: var(--font-size-meta);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  text-transform: uppercase;
}

.framework-header h2 {
  margin-top: 0.3rem;
  color: var(--text-primary);
  font-size: clamp(1.35rem, 2.4vw, 1.75rem);
  font-weight: 700;
  line-height: 1.25;
  text-wrap: balance;
}

.framework-header p {
  max-width: 42rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.7;
  text-wrap: pretty;
}

.framework-flow {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0;
  margin: 1.25rem 0 0;
  padding: 0;
  list-style: none;
}

.framework-step {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.95rem 0.9rem;
  background: rgba(7, 5, 4, 0.36);
  border-block: 1px solid var(--border-subtle);
  border-right: 1px solid var(--border-subtle);
  position: relative;
}

.step-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  white-space: nowrap;
}

.framework-step:first-child {
  border-left: 1px solid var(--border-subtle);
  border-radius: var(--radius-md) 0 0 var(--radius-md);
}

.framework-step:last-child {
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
}

.step-marker {
  flex: 0 0 28px;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-inverse);
  background: var(--accent-primary-strong);
  border-radius: 50%;
  font-family: var(--font-family-mono);
  font-size: var(--text-xs);
  font-weight: 700;
}

.step-name {
  display: block;
  min-width: 0;
  color: var(--accent-primary-strong);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.25;
  text-transform: uppercase;
}

.step-copy h3 {
  margin-top: 0;
  color: var(--text-primary);
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.4;
}

.step-copy p {
  margin-top: 0.35rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.65;
  text-wrap: pretty;
}

.framework-note {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.35rem 1rem;
  margin-top: 0.85rem;
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.framework-note strong {
  color: var(--text-secondary);
  font-family: var(--font-family-mono);
}

@media (max-width: 1080px) {
  .framework-flow {
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 0.65rem;
  }

  .framework-step,
  .framework-step:first-child,
  .framework-step:last-child {
    border: 1px solid var(--hairline-border);
    border-radius: var(--radius-md);
  }
}

@media (max-width: 560px) {
  .framework-flow {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 520px) {
  .framework-intro {
    padding: 1rem;
  }

  .framework-step {
    padding: 0.78rem 0.72rem;
  }
}
</style>
