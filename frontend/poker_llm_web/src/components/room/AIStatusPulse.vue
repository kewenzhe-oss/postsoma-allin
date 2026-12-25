<template>
  <div class="ai-status-pulse">
    <div class="pulse-ring" aria-hidden="true"></div>
    <div class="pulse-ring delay" aria-hidden="true"></div>
    <div class="status-content">
      <span class="text">{{ thinkingLabel }}</span>
      <span class="dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { isZh } from '@/i18n/locale.js'
import { useOnlineStore } from '@/stores/online'

const onlineStore = useOnlineStore()
const thinkingLabel = computed(() => {
  if (onlineStore.roomMode === 'human_vs_ai') {
    return isZh.value ? 'AI 正在思考' : 'AI is thinking'
  }
  return isZh.value ? '对手正在思考' : 'Opponent is thinking'
})
</script>
<style scoped>
.ai-status-pulse {
  position: relative;
  background: rgba(18, 27, 33, 0.92);
  border: 1px solid rgba(217, 173, 88, 0.35);
  padding: 0.5rem 1rem;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  gap: 0.5rem;
  z-index: 50;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.5);
  white-space: nowrap;
}

.pulse-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 100%;
  height: 100%;
  transform: translate(-50%, -50%);
  border-radius: var(--radius-pill);
  border: 2px solid var(--accent-primary);
  opacity: 0;
  animation: pulse 2s cubic-bezier(0.215, 0.61, 0.355, 1) infinite;
  pointer-events: none;
}

.pulse-ring.delay {
  animation-delay: 1s;
}

.status-content {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--accent-turn);
  font-weight: 700;
  font-size: var(--text-sm);
}

.dots span {
  animation: blink 1.4s infinite both;
}

.dots span:nth-child(2) { animation-delay: 0.2s; }
.dots span:nth-child(3) { animation-delay: 0.4s; }

@keyframes pulse {
  0% { transform: translate(-50%, -50%) scale(1); opacity: 0.8; }
  100% { transform: translate(-50%, -50%) scale(1.3); opacity: 0; }
}

@keyframes blink {
  0%, 100% { opacity: 0.2; }
  20% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) { .pulse-ring, .dots span { animation:none; } }
</style>
