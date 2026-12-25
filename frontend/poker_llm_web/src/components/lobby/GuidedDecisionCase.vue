<template>
  <section class="guided-case" :aria-label="isZh ? '完整五问示例' : 'Guided five-question example'">
    <details>
      <summary>
        <span class="summary-title">{{ local(GUIDED_CASE.title) }}</span>
        <span class="summary-cta">{{ isZh ? '试走 1 题示例 →' : 'Try 1 example →' }}</span>
      </summary>
      <p>{{ local(GUIDED_CASE.context) }}</p>
      <aside>{{ local(GUIDED_CASE.assumption) }}</aside>
      <LearningQuestions :questions="GUIDED_CASE.steps" :title="isZh ? '五问到决定' : 'Five questions to a decision'" />
    </details>
  </section>
</template>
<script setup>
import LearningQuestions from './LearningQuestions.vue'
import { GUIDED_CASE } from '@/training/lessons/decision-learning.js'
import { isZh } from '@/i18n/locale.js'
const local = value => value[isZh.value ? 'zh' : 'en']
</script>
<style scoped>
.guided-case {
  width: 100%;
  margin-top: 1rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--hairline-border);
  color: var(--text-primary);
}
summary {
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  cursor: pointer;
  list-style: none;
  font-weight: 600;
  line-height: 1.5;
  padding: 0.25rem 0;
}
summary::-webkit-details-marker {
  display: none;
}
.summary-title {
  color: var(--text-secondary);
  font-size: var(--text-sm);
}
.summary-cta {
  color: var(--accent-primary-strong);
  font-size: var(--text-sm);
  font-weight: 600;
  white-space: nowrap;
}
summary:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 3px;
  border-radius: var(--radius-sm);
}
p, aside {
  font-size: var(--text-sm);
  line-height: 1.65;
  margin-top: 0.85rem;
}
aside {
  padding: 0.85rem 1rem;
  border-left: 3px solid var(--accent-primary);
  background: rgba(7, 5, 4, 0.3);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  color: var(--text-secondary);
}
</style>
