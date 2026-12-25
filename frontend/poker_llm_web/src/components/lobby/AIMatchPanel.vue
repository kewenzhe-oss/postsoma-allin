<template>
  <ElementThemeShell>
  <div class="panel-container">
    <div class="panel-card ai-panel-card">
      <div class="panel-header">
        <h2>{{ copy.title }}</h2>
          <span class="beta-badge">BYOK</span>
      </div>

      <div class="form-content">
        <div class="form-group">
          <label for="ai-display-name">{{ copy.displayName }}</label>
          <el-input
            id="ai-display-name"
            v-model="displayName"
            name="ai-display-name"
            autocomplete="nickname"
            spellcheck="false"
            :placeholder="copy.namePlaceholder"
            :aria-label="copy.displayName"
            class="panel-input"
          />
        </div>

        <div class="form-group">
          <label for="ai-base-url">Base URL / Endpoint</label>
          <el-input
            id="ai-base-url"
            v-model="aiBaseUrl"
            type="url"
            name="ai-base-url"
            autocomplete="off"
            spellcheck="false"
            placeholder="https://api.openai.com/v1"
            :aria-label="isZh ? 'Base URL 或端点' : 'Base URL or endpoint'"
            class="panel-input"
            @input="onBaseUrlInput"
            @blur="onBaseUrlBlur"
          >
            <template #prefix><el-icon aria-hidden="true" class="url-prefix-icon"><Link /></el-icon></template>
          </el-input>
          <p class="field-hint">{{ copy.customEndpointHint }}</p>
          <p class="field-hint">{{ copy.endpointChangeHint }}</p>
          <p v-if="endpointPolicyError" class="field-hint field-hint-error" role="alert">
            {{ endpointPolicyError }}
          </p>
        </div>

        <div class="form-group">
          <label for="ai-model-name">Model</label>
          <el-input
            id="ai-model-name"
            v-model="aiModel"
            name="ai-model"
            autocomplete="off"
            spellcheck="false"
            placeholder="e.g. GPT-6.3 Astra"
            aria-label="Model"
            class="panel-input"
            @input="invalidateValidation"
          />
        </div>

        <div class="form-group">
          <div class="label-row">
            <label for="ai-api-key">{{ apiKeyLabel }}</label>
            <button
              v-if="aiKey"
              type="button"
              class="clear-key-btn"
              @click="clearSavedKey"
            >
              {{ copy.clearKey }}
            </button>
          </div>
          <el-input
            id="ai-api-key"
            v-model="aiKey"
            type="password"
            name="byok-api-key"
            autocomplete="off"
            spellcheck="false"
            :placeholder="copy.apiKeyPlaceholder"
            :aria-label="apiKeyLabel"
            show-password
            class="panel-input"
            @input="onApiKeyInput"
          />
          <p class="field-hint">{{ copy.keyNotStoredHint }}</p>
          <p v-if="keyClearedNotice" class="field-hint field-hint-warning" role="status">
            {{ copy.keyClearedByHostChange }}
          </p>
        </div>

        <div class="action-section">
          <div class="status-indicator" v-if="validationState.status !== 'idle'" aria-live="polite">
            <el-alert
              v-if="validationState.status === 'success'"
              :title="copy.connectionVerified"
              type="success"
              show-icon
              :closable="false"
            />
            <el-alert
              v-else-if="validationState.status === 'error'"
              :title="validationState.errorMessage || copy.connectionFailed"
              type="error"
              show-icon
              :closable="false"
            />
          </div>

          <div class="button-group">
            <el-button
              type="info"
              plain
              class="test-btn"
              @click="handleTestConnection"
              :loading="activeAction === 'test'"
              :disabled="!canTest || isBusy"
            >
              {{ copy.testConnection }}
            </el-button>

            <el-button
              type="success"
              class="start-btn panel-btn"
              @click="handleStartMatch"
              :loading="activeAction === 'start' || startingMatch"
              :disabled="!canTest || isBusy"
            >
              {{ validationState.status === 'success' ? copy.startMatch : copy.verifyAndStart }}
            </el-button>
          </div>
        </div>
      </div>
    </div>
  </div>
  </ElementThemeShell>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import {
  useOnlineStore,
  classifyByokError,
  describeOnlineError,
  isByokPolicyError
} from '@/stores/online'
import { scrubLegacyByokStorage } from '@/services/byokStorage.js'
import {
  ElAlert,
  ElButton,
  ElIcon,
  ElInput,
  ElMessage
} from 'element-plus'
import ElementThemeShell from '@/components/common/ElementThemeShell.vue'
import { Link } from '@element-plus/icons-vue'
import { isZh } from '@/i18n/locale.js'

const router = useRouter()
const onlineStore = useOnlineStore()

const OFFICIAL_HOST_TO_PROVIDER = Object.freeze({
  'api.openai.com': 'openai',
  'api.deepseek.com': 'deepseek',
  'openrouter.ai': 'openrouter',
  'dashscope.aliyuncs.com': 'qwen',
  'generativelanguage.googleapis.com': 'gemini'
})

// State
const displayName = ref('Player 1')
const aiModel = ref('')
const aiKey = ref('')
const aiBaseUrl = ref('')
const keyBoundHost = ref('')
const keyClearedNotice = ref(false)

const startingMatch = ref(false)
const activeAction = ref(null)
const validationState = ref({
  status: 'idle', // 'idle' | 'testing' | 'success' | 'error'
  errorCode: null,
  errorMessage: null,
  signature: null
})
const isBusy = computed(() => activeAction.value !== null || startingMatch.value)

let validationRequestId = 0
let validationController = null

const copy = computed(() => isZh.value
  ? {
      title: '创建 AI 对局（自带 API 密钥）',
      displayName: '显示名称',
      namePlaceholder: '输入你的名称',
      customEndpointHint: '支持常见官方及站方核准的 HTTPS 端点（如 api.openai.com、api.deepseek.com、generativelanguage.googleapis.com、api.gptsapi.net、api.mistral.ai；仅限标准 443 端口）。',
      endpointChangeHint: '更换目标主机时，会自动清空已填写的 API Key 与验证结果。',
      keyClearedByHostChange: '已更换目标主机，为安全起见已清空原 API Key，请重新输入。',
      keyNotStoredHint: '为安全起见，API Key 只保留在当前页面内存中，不会写入浏览器存储；刷新后需重新填写。',
      connectionVerified: '连接验证成功',
      connectionFailed: '连接失败',
      testConnection: '测试连接',
      startMatch: '开始对局',
      verifyAndStart: '验证并开始对局',
      clearKey: '清除密钥',
      nameRequired: '请输入显示名称。',
      verifyFirst: '请先测试连接。',
      createFailed: '创建房间失败。',
      apiKeyPlaceholder: '输入 API Key'
    }
  : {
      title: 'Host AI Match',
      displayName: 'Display Name',
      namePlaceholder: 'Enter your name',
      customEndpointHint: 'Supports approved official and proxy HTTPS endpoints (e.g. api.openai.com, api.deepseek.com, generativelanguage.googleapis.com, api.gptsapi.net, api.mistral.ai on port 443).',
      endpointChangeHint: 'Changing the destination host clears the entered API key and verification result.',
      keyClearedByHostChange: 'Destination host changed—your previous API key was cleared for safety. Please re-enter it.',
      keyNotStoredHint: 'For security, your API key stays in page memory only and is never written to browser storage. Re-enter it after a refresh.',
      connectionVerified: 'Connection Verified',
      connectionFailed: 'Connection Failed',
      testConnection: 'Test Connection',
      startMatch: 'Start Match',
      verifyAndStart: 'Verify & Start Match',
      clearKey: 'Clear key',
      nameRequired: 'Display name is required.',
      verifyFirst: 'Please test connection first.',
      createFailed: 'Failed to create room.',
      apiKeyPlaceholder: 'Enter your API key'
    })

// Load non-sensitive cached preferences on mount; legacy keys are scrubbed first.
onMounted(() => {
  displayName.value = localStorage.getItem('poker_hva_name') || 'Player 1'
  scrubLegacyByokStorage()
  try {
    const cachedConfig = localStorage.getItem('poker_ai_config')
    if (cachedConfig) {
      const parsed = JSON.parse(cachedConfig)
      aiModel.value = typeof parsed?.model === 'string' ? parsed.model : ''
    }
  } catch {
    aiModel.value = ''
  }
})

onBeforeUnmount(() => {
  validationRequestId += 1
  if (validationController) {
    try { validationController.abort() } catch {}
    validationController = null
  }
})

const extractEndpointHost = (raw) => {
  const value = String(raw || '').trim()
  if (!value) return ''
  try {
    return new URL(value).hostname.toLowerCase()
  } catch {
    return ''
  }
}

const inferredProvider = computed(() => (
  OFFICIAL_HOST_TO_PROVIDER[extractEndpointHost(aiBaseUrl.value)] || 'custom'
))

const apiKeyLabel = computed(() => inferredProvider.value === 'gemini' ? 'Gemini API Key' : 'API Key')

const clearSavedKey = () => {
  aiKey.value = ''
  keyBoundHost.value = ''
  keyClearedNotice.value = false
  invalidateValidation()
  cacheNonSensitiveConfig()
}

const trimmedBaseUrl = computed(() => aiBaseUrl.value.trim())

// Mirror the backend policy: HTTPS on the standard port, no credentials/fragments.
const validateEndpointUrl = (raw) => {
  const value = String(raw || '').trim()
  if (!value) return ''
  if (/[\u0000-\u0020\u007f\\]/.test(value)) return 'INVALID_ENDPOINT'
  let url
  try {
    url = new URL(value)
  } catch {
    return 'INVALID_ENDPOINT'
  }
  if (url.protocol !== 'https:' || !url.hostname) return 'HTTPS_REQUIRED'
  if (url.username || url.password) return 'HTTPS_REQUIRED'
  if (url.hash) return 'INVALID_ENDPOINT'
  if (url.port && url.port !== '443') return 'HTTPS_REQUIRED'
  return ''
}

const endpointPolicyErrorCode = computed(() => validateEndpointUrl(trimmedBaseUrl.value))
const endpointPolicyError = computed(() => (
  endpointPolicyErrorCode.value
    ? describeOnlineError(endpointPolicyErrorCode.value, '', isZh.value)
    : ''
))

const canTest = computed(() => Boolean(
  trimmedBaseUrl.value &&
  aiModel.value.trim() &&
  aiKey.value.trim() &&
  !endpointPolicyErrorCode.value
))

const currentConfigSnapshot = () => ({
  provider_name: inferredProvider.value,
  model: aiModel.value.trim(),
  api_key: aiKey.value.trim(),
  base_url: trimmedBaseUrl.value
})

const configSignature = (config) => (
  [config.provider_name, config.model, config.api_key, config.base_url || ''].join('\u0000')
)

// Actions
const invalidateValidation = () => {
  validationRequestId += 1
  if (validationController) {
    try { validationController.abort() } catch {}
    validationController = null
  }
  validationState.value = { status: 'idle', errorCode: null, errorMessage: null, signature: null }
}

const onApiKeyInput = () => {
  keyClearedNotice.value = false
  if (aiKey.value.trim()) {
    const host = extractEndpointHost(aiBaseUrl.value)
    keyBoundHost.value = (host && host.includes('.')) ? host : ''
  } else {
    keyBoundHost.value = ''
  }
  invalidateValidation()
}

const onBaseUrlInput = () => {
  const raw = trimmedBaseUrl.value
  const effectiveNextHost = extractEndpointHost(raw)

  // Only clear an existing key when switching away from an already-bound host
  // to a different valid destination host. Never wipe during first-time URL typing.
  if (
    aiKey.value &&
    keyBoundHost.value &&
    effectiveNextHost &&
    effectiveNextHost.includes('.') &&
    !validateEndpointUrl(raw) &&
    effectiveNextHost !== keyBoundHost.value
  ) {
    aiKey.value = ''
    keyBoundHost.value = ''
    keyClearedNotice.value = true
  }
  invalidateValidation()
}

const onBaseUrlBlur = () => {
  const raw = trimmedBaseUrl.value
  const effectiveNextHost = extractEndpointHost(raw)
  if (
    aiKey.value.trim() &&
    !keyBoundHost.value &&
    effectiveNextHost &&
    effectiveNextHost.includes('.') &&
    !validateEndpointUrl(raw)
  ) {
    keyBoundHost.value = effectiveNextHost
  }
}

const cacheNonSensitiveConfig = () => {
  scrubLegacyByokStorage()
  try {
    localStorage.setItem('poker_hva_name', displayName.value.trim() || 'Player 1')
    const provider = inferredProvider.value
    const model = aiModel.value.trim()
    if (model) {
      localStorage.setItem('poker_ai_config', JSON.stringify({ provider, model }))
    } else {
      localStorage.removeItem('poker_ai_config')
    }
  } catch {}
}

const runConnectionTest = async () => {
  const config = currentConfigSnapshot()
  const signature = configSignature(config)
  const requestId = ++validationRequestId
  if (validationController) {
    try { validationController.abort() } catch {}
  }
  const controller = new AbortController()
  validationController = controller

  const clientPolicyCode = !config.base_url
    ? 'MISSING_BASE_URL'
    : validateEndpointUrl(config.base_url)
  if (clientPolicyCode) {
    validationState.value = {
      status: 'error',
      errorCode: clientPolicyCode,
      errorMessage: describeOnlineError(clientPolicyCode, '', isZh.value),
      signature: null
    }
    return false
  }

  validationState.value = { status: 'testing', errorCode: null, errorMessage: null, signature }
  cacheNonSensitiveConfig()

  try {
    const baseUrl = import.meta.env.VITE_API_URL || ''
    const res = await fetch(`${baseUrl}/api/ai/test-connection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
      signal: controller.signal
    })
    let data = null
    try { data = await res.json() } catch { data = null }

    // Ignore stale responses after inputs changed, a newer test started, or unmount.
    if (requestId !== validationRequestId || controller.signal.aborted) return false

    if (!res.ok || !data || !data.ok) {
      const rawCode = data?.error_code || data?.code || ''
      const rawMessage = typeof data?.message === 'string'
        ? data.message
        : (typeof data?.detail === 'string' ? data.detail : '')
      const code = classifyByokError(rawCode, rawMessage)
      validationState.value = {
        status: 'error',
        errorCode: code || null,
        errorMessage: describeOnlineError(code, rawMessage || copy.value.connectionFailed, isZh.value),
        signature: null
      }
      return false
    }
    validationState.value = { status: 'success', errorCode: null, errorMessage: null, signature }
    return true
  } catch (err) {
    if (requestId !== validationRequestId || controller.signal.aborted || err?.name === 'AbortError') {
      return false
    }
    const code = classifyByokError(err?.code, err?.message)
    validationState.value = {
      status: 'error',
      errorCode: code || null,
      errorMessage: describeOnlineError(code, err?.message || copy.value.connectionFailed, isZh.value),
      signature: null
    }
    return false
  } finally {
    if (validationController === controller) validationController = null
  }
}

const handleTestConnection = async () => {
  if (isBusy.value || !canTest.value) return
  activeAction.value = 'test'
  try {
    await runConnectionTest()
  } finally {
    activeAction.value = null
  }
}

const handleStartMatch = async () => {
  const name = displayName.value.trim()
  if (!name) return ElMessage.warning(copy.value.nameRequired)
  if (isBusy.value) return
  if (!canTest.value) {
    if (endpointPolicyErrorCode.value) {
      ElMessage.error(describeOnlineError(endpointPolicyErrorCode.value, '', isZh.value))
    } else if (!trimmedBaseUrl.value) {
      ElMessage.warning(describeOnlineError('MISSING_BASE_URL', '', isZh.value))
    }
    return
  }
  activeAction.value = 'start'
  const snapshot = currentConfigSnapshot()
  const signature = configSignature(snapshot)

  try {
    if (validationState.value.status !== 'success' || validationState.value.signature !== signature) {
      const ok = await runConnectionTest()
      if (!ok) return
    }

    // Only start when the validated snapshot is still exactly what is on screen.
    const latest = currentConfigSnapshot()
    if (
      configSignature(latest) !== signature ||
      validationState.value.status !== 'success' ||
      validationState.value.signature !== signature
    ) {
      return
    }

    startingMatch.value = true
    cacheNonSensitiveConfig()
    const roomId = await onlineStore.createRoom('human_vs_ai', name, { ...latest })

    // Clear API key from component state after it has been handed off.
    validationRequestId += 1
    aiKey.value = ''
    validationState.value = { status: 'idle', errorCode: null, errorMessage: null, signature: null }
    router.replace(`/room/${roomId}`)
  } catch (err) {
    const code = classifyByokError(err?.code, err?.message)
    const message = describeOnlineError(code, err?.message || copy.value.createFailed, isZh.value)
    if (isByokPolicyError(code)) {
      validationState.value = { status: 'error', errorCode: code, errorMessage: message, signature: null }
    }
    ElMessage.error(message)
  } finally {
    startingMatch.value = false
    activeAction.value = null
  }
}
</script>

<style scoped>
.panel-container {
  display: flex;
  justify-content: center;
  width: 100%;
  min-width: 0;
}

.panel-card {
  width: 100%;
  max-width: 480px;
  min-width: 0;
  overflow-x: clip;
  background: var(--bg-panel);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: 2rem;
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(18px);
}

.ai-panel-card {
  border-top: 3px solid var(--accent-ai);
}

.panel-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 2rem;
}

.panel-header h2 {
  margin: 0;
  font-size: var(--text-xl);
  color: var(--text-primary);
  font-weight: 700;
}

.beta-badge {
  font-size: var(--text-xs);
  background: rgba(217, 173, 88, 0.12);
  color: var(--accent-turn);
  padding: 0.2rem 0.55rem;
  border-radius: var(--radius-pill);
  font-weight: 700;
  border: 1px solid rgba(217, 173, 88, 0.26);
}

.form-content {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-width: 0;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.form-group label {
  font-size: var(--text-sm);
  color: var(--text-secondary);
  font-weight: 600;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.clear-key-btn {
  min-height: 32px;
  background: transparent;
  border: 0;
  padding: 0.25rem 0.35rem;
  color: var(--text-tertiary);
  font-size: var(--text-xs);
  font-weight: 700;
  cursor: pointer;
}

.clear-key-btn:hover {
  color: var(--danger);
}

.field-hint {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--text-tertiary);
  padding-left: 2px;
}

.field-hint-warning {
  color: var(--accent-primary-strong);
}

.field-hint-error {
  color: var(--danger);
  font-weight: 600;
}

.action-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-top: 1rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--border-subtle);
  min-width: 0;
}

.status-indicator {
  min-width: 0;
}

.status-indicator :deep(.el-alert__content) {
  min-width: 0;
}

.status-indicator :deep(.el-alert__title) {
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.45;
}

.status-indicator :deep(.el-alert) {
  background-color: transparent;
  border: 1px solid currentColor;
  padding: 0.5rem 1rem;
}

.status-indicator :deep(.el-alert--success) {
  color: var(--success);
}

.status-indicator :deep(.el-alert--error) {
  color: var(--danger);
}

.button-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  width: 100%;
  min-width: 0;
}

.button-group :deep(.el-button) {
  margin-left: 0 !important;
  min-width: 0;
  min-height: 44px;
  max-width: 100%;
  border-radius: var(--radius-md);
}

.button-group :deep(.test-btn) {
  flex: 1;
  background-color: rgba(255, 255, 255, 0.05) !important;
  border-color: var(--hairline-border) !important;
  color: var(--text-primary) !important;
  font-weight: 600;
}

@media (hover: hover) {
  .button-group :deep(.test-btn:hover:not(.is-disabled)) {
    background-color: rgba(255, 255, 255, 0.1) !important;
    border-color: var(--border-strong) !important;
    color: var(--text-primary) !important;
  }
}

.button-group :deep(.test-btn:disabled),
.button-group :deep(.test-btn.is-disabled) {
  background-color: rgba(255, 255, 255, 0.025) !important;
  border-color: var(--hairline-border) !important;
  color: var(--text-tertiary) !important;
}

.start-btn {
  flex: 2;
  font-weight: 700;
  background-color: var(--accent-primary);
  border-color: var(--accent-primary);
  color: var(--text-inverse);
}

.start-btn:hover:not(:disabled) {
  background-color: var(--accent-primary-strong);
  border-color: var(--accent-primary-strong);
}

.start-btn:disabled {
  background-color: var(--bg-panel-raised);
  border-color: var(--border-subtle);
  color: var(--text-tertiary);
}

/* Animations */
.slide-fade-enter-active {
  transition: transform 0.4s ease-out, opacity 0.4s ease-out, background-color 0.4s ease-out, border-color 0.4s ease-out, color 0.4s ease-out, box-shadow 0.4s ease-out;
}
.slide-fade-leave-active {
  transition: transform 0.3s cubic-bezier(1, 0.5, 0.8, 1), opacity 0.3s cubic-bezier(1, 0.5, 0.8, 1), background-color 0.3s cubic-bezier(1, 0.5, 0.8, 1), border-color 0.3s cubic-bezier(1, 0.5, 0.8, 1), color 0.3s cubic-bezier(1, 0.5, 0.8, 1), box-shadow 0.3s cubic-bezier(1, 0.5, 0.8, 1);
}
.slide-fade-enter-from,
.slide-fade-leave-to {
  transform: translateY(-10px);
  opacity: 0;
}

@media (max-width: 560px) {
  .panel-card {
    padding: 1.25rem 1rem 1.5rem;
  }

  .panel-header {
    margin-bottom: 1.25rem;
  }

  .button-group {
    flex-direction: column;
  }

  .test-btn,
  .start-btn {
    width: 100%;
    flex: none;
  }

  .clear-key-btn {
    min-height: 44px;
  }
}
</style>
