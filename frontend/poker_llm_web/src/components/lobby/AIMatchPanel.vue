<template>
  <div class="panel-container">
    <div class="panel-card ai-panel-card">
      <div class="panel-header">
        <h2>{{ copy.title }}</h2>
          <span class="beta-badge">BYOK</span>
      </div>

      <div class="form-content">
        <!-- Step 1: Basic Info -->
        <div class="form-group">
          <label>{{ copy.displayName }}</label>
          <el-input
            v-model="displayName"
            :placeholder="copy.namePlaceholder"
            :aria-label="copy.displayName"
            class="panel-input"
          />
        </div>

        <div class="form-group">
          <label>{{ copy.aiProvider }}</label>
          <el-select
            v-model="aiProvider"
            :placeholder="copy.providerPlaceholder"
            :aria-label="copy.aiProvider"
            class="panel-input full-width"
            @change="onProviderChange"
          >
            <el-option label="OpenAI" value="openai" />
            <el-option label="DeepSeek" value="deepseek" />
            <el-option label="OpenRouter" value="openrouter" />
            <el-option label="Qwen" value="qwen" />
            <el-option label="Gemini" value="gemini" />
            <el-option :label="copy.customProvider" value="custom" />
          </el-select>
        </div>

        <!-- Step 2: API Key (Revealed only if Provider selected) -->
        <transition name="slide-fade">
          <div v-if="aiProvider" class="step-container">
            <div class="form-group">
              <div class="label-row">
                <label>{{ apiKeyLabel }}</label>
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
                v-model="aiKey"
                type="password"
                name="byok-api-key"
                autocomplete="off"
                spellcheck="false"
                :placeholder="apiKeyPlaceholder"
                :aria-label="apiKeyLabel"
                show-password
                class="panel-input"
                @input="invalidateValidation"
              />
              <p class="field-hint">{{ copy.keyNotStoredHint }}</p>
            </div>

            <!-- Step 3: Advanced Config Toggle -->
            <button
              type="button"
              class="advanced-toggle"
              :aria-expanded="showAdvanced"
              @click="showAdvanced = !showAdvanced"
            >
              <span class="toggle-text">
                <el-icon><Setting /></el-icon>
                {{ showAdvanced ? copy.hideDetails : `${copy.connectionDetails} (${aiModel || copy.defaultModel})` }}
              </span>
              <el-icon :class="{ 'rotated': showAdvanced }"><CaretRight /></el-icon>
            </button>

            <!-- Step 3.5: Advanced Config Form -->
            <el-collapse-transition>
              <div v-show="showAdvanced" class="advanced-config">
                <div class="form-group">
                  <label>Model</label>
                  <el-input
                    v-model="aiModel"
                    :placeholder="modelPlaceholder"
                    aria-label="Model"
                    class="panel-input"
                    @input="invalidateValidation"
                  />
                  <div v-if="modelPresets.length" class="model-presets">
                    <button
                      v-for="preset in modelPresets"
                      :key="preset"
                      type="button"
                      class="preset-chip"
                      :class="{ 'is-active': aiModel === preset }"
                      @click="selectModelPreset(preset)"
                    >
                      {{ preset }}
                    </button>
                  </div>
                </div>

                <div class="form-group">
                  <label>Base URL / Endpoint {{ aiProvider === 'custom' ? copy.required : copy.optional }}</label>
                  <el-input
                    v-model="aiBaseUrl"
                    :placeholder="defaultBaseUrlHint"
                    :aria-label="isZh ? 'Base URL 或端点' : 'Base URL or endpoint'"
                    class="panel-input"
                    @input="onBaseUrlInput"
                  >
                    <template #prefix><el-icon class="url-prefix-icon"><Link /></el-icon></template>
                  </el-input>
                  <p class="field-hint">
                    {{ aiProvider === 'custom' ? copy.customEndpointHint : copy.officialApiHint }}
                  </p>
                  <p class="field-hint">{{ copy.endpointChangeHint }}</p>
                  <p v-if="endpointPolicyError" class="field-hint field-hint-error" role="alert">
                    {{ endpointPolicyError }}
                  </p>
                </div>
              </div>
            </el-collapse-transition>
          </div>
        </transition>

        <!-- Step 4: Verification & Action -->
        <transition name="slide-fade">
          <div v-if="aiProvider && aiKey" class="action-section">
            <div class="status-indicator" v-if="validationState.status !== 'idle'">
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
        </transition>
      </div>
    </div>
  </div>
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
import { ElMessage } from 'element-plus'
import { Setting, CaretRight, Link } from '@element-plus/icons-vue'
import { isZh } from '@/i18n/locale.js'

const router = useRouter()
const onlineStore = useOnlineStore()

const KNOWN_PROVIDERS = ['openai', 'deepseek', 'openrouter', 'qwen', 'gemini', 'custom']
const DEFAULT_MODELS = {
  openai: 'gpt-4o-mini',
  deepseek: 'deepseek-chat',
  openrouter: 'openai/gpt-4o-mini',
  qwen: 'qwen-plus',
  gemini: 'gemini-3.5-flash-lite'
}
const RETIRED_GEMINI_PRESETS = new Set(['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash'])

// State
const displayName = ref('Player 1')
const aiProvider = ref('')
const aiModel = ref('')
const aiKey = ref('')
const aiBaseUrl = ref('')

const showAdvanced = ref(false)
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
      title: '创建 AI 对局',
      displayName: '显示名称',
      namePlaceholder: '输入你的名称',
      aiProvider: 'AI Provider',
      providerPlaceholder: '选择 Provider',
      customProvider: '自定义（兼容 OpenAI）',
      hideDetails: '收起连接详情',
      connectionDetails: '连接详情',
      required: '（必填）',
      optional: '（可选）',
      customEndpointHint: 'BYOK 请求由站方服务器代发。只允许站方核准的 HTTPS 主机（标准 443 端口，不含账号信息或 URL 片段）；api.gptsapi.net 与 api.mistral.ai 已预核准。',
      officialApiHint: '留空则使用官方 API；代理地址同样受站方 HTTPS 主机白名单保护。',
      endpointChangeHint: '更改 Provider 或端点会清空已填写的 API Key 与验证结果。',
      keyNotStoredHint: '为安全起见，API Key 只保留在当前页面内存中，不会写入浏览器存储；刷新后需重新填写。',
      connectionVerified: '连接验证成功',
      connectionFailed: '连接失败',
      testConnection: '测试连接',
      startMatch: '开始对局',
      verifyAndStart: '验证并开始对局',
      clearKey: '清除密钥',
      defaultModel: '默认模型',
      nameRequired: '请输入显示名称。',
      verifyFirst: '请先测试连接。',
      createFailed: '创建房间失败。',
      apiKeyPlaceholder: (provider) => `输入 ${provider} API Key`,
      customEndpoint: '自定义 endpoint URL'
    }
  : {
      title: 'Host AI Match',
      displayName: 'Display Name',
      namePlaceholder: 'Enter your name',
      aiProvider: 'AI Provider',
      providerPlaceholder: 'Select Provider',
      customProvider: 'Custom (OpenAI-compatible)',
      hideDetails: 'Hide details',
      connectionDetails: 'Connection details',
      required: '(Required)',
      optional: '(Optional)',
      customEndpointHint: 'The site server sends BYOK requests. Only site-approved HTTPS hosts are accepted on the standard port, with no credentials or fragments. api.gptsapi.net and api.mistral.ai are pre-approved.',
      officialApiHint: 'Leave blank to use the official API. Proxy URLs are also protected by the site HTTPS host allowlist.',
      endpointChangeHint: 'Changing the provider or endpoint clears the entered API key and verification result.',
      keyNotStoredHint: 'For security, your API key stays in page memory only and is never written to browser storage. Re-enter it after a refresh.',
      connectionVerified: 'Connection Verified',
      connectionFailed: 'Connection Failed',
      testConnection: 'Test Connection',
      startMatch: 'Start Match',
      verifyAndStart: 'Verify & Start Match',
      clearKey: 'Clear key',
      defaultModel: 'Default model',
      nameRequired: 'Display name is required.',
      verifyFirst: 'Please test connection first.',
      createFailed: 'Failed to create room.',
      apiKeyPlaceholder: (provider) => `Enter your ${provider} API key`,
      customEndpoint: 'Custom endpoint URL'
    })

// Load non-sensitive cached preferences on mount; legacy keys are scrubbed first.
onMounted(() => {
  displayName.value = localStorage.getItem('poker_hva_name') || 'Player 1'
  scrubLegacyByokStorage()
  try {
    const cachedConfig = localStorage.getItem('poker_ai_config')
    if (cachedConfig) {
      const parsed = JSON.parse(cachedConfig)
      const provider = typeof parsed?.provider === 'string' && KNOWN_PROVIDERS.includes(parsed.provider)
        ? parsed.provider
        : ''
      aiProvider.value = provider
      const cachedModel = provider && typeof parsed?.model === 'string' ? parsed.model : ''
      aiModel.value = provider === 'gemini' && RETIRED_GEMINI_PRESETS.has(cachedModel)
        ? DEFAULT_MODELS.gemini
        : cachedModel
      if (provider === 'custom') showAdvanced.value = true
    }
  } catch {
    aiProvider.value = ''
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

// Computed placeholders
const apiKeyLabel = computed(() => aiProvider.value === 'gemini' ? 'Gemini API Key' : 'API Key')
const apiKeyPlaceholder = computed(() => copy.value.apiKeyPlaceholder(aiProvider.value))

const modelPlaceholder = computed(() => {
  const hints = {
    openai: 'e.g. gpt-4o',
    deepseek: 'e.g. deepseek-chat',
    openrouter: 'e.g. openai/gpt-4o',
    qwen: 'e.g. qwen-plus',
    gemini: `e.g. ${DEFAULT_MODELS.gemini}`,
    custom: 'Model name'
  }
  return hints[aiProvider.value] || 'Model name'
})

const modelPresets = computed(() => {
  const presets = {
    openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    deepseek: ['deepseek-chat', 'deepseek-reasoner'],
    openrouter: ['openai/gpt-4o-mini', 'deepseek/deepseek-chat', 'anthropic/claude-3.5-haiku'],
    qwen: ['qwen-plus', 'qwen-max', 'qwen-turbo'],
    gemini: [DEFAULT_MODELS.gemini, 'gemini-3.8-flash']
  }
  return presets[aiProvider.value] || []
})

const selectModelPreset = (preset) => {
  aiModel.value = preset
  invalidateValidation()
}

const clearSavedKey = () => {
  aiKey.value = ''
  invalidateValidation()
  cacheNonSensitiveConfig()
}

const defaultBaseUrlHint = computed(() => {
  const defaults = {
    openai: 'https://api.openai.com/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    gemini: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
  }
  return defaults[aiProvider.value] || copy.value.customEndpoint
})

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

const canTest = computed(() => {
  if (!aiProvider.value || !aiModel.value.trim() || !aiKey.value.trim()) return false
  if (aiProvider.value === 'custom' && !trimmedBaseUrl.value) return false
  return !endpointPolicyErrorCode.value
})

const currentConfigSnapshot = () => {
  const config = {
    provider_name: aiProvider.value,
    model: aiModel.value.trim(),
    api_key: aiKey.value.trim()
  }
  if (trimmedBaseUrl.value) config.base_url = trimmedBaseUrl.value
  return config
}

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

const onProviderChange = () => {
  // BYOK is bound to provider + destination: switching clears key and verification.
  aiKey.value = ''
  aiBaseUrl.value = ''
  invalidateValidation()

  if (aiProvider.value !== 'custom') {
    aiModel.value = DEFAULT_MODELS[aiProvider.value] || ''
    showAdvanced.value = false
  } else {
    aiModel.value = ''
    showAdvanced.value = true
  }
}

const onBaseUrlInput = () => {
  // A key entered for another destination must not be reused.
  if (aiKey.value) aiKey.value = ''
  invalidateValidation()
}

const cacheNonSensitiveConfig = () => {
  scrubLegacyByokStorage()
  try {
    localStorage.setItem('poker_hva_name', displayName.value.trim() || 'Player 1')
    const provider = aiProvider.value
    const model = aiModel.value.trim()
    if (provider) {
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

  const clientPolicyCode = aiProvider.value === 'custom' && !config.base_url
    ? 'MISSING_BASE_URL'
    : validateEndpointUrl(config.base_url || '')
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
    } else if (aiProvider.value === 'custom' && !trimmedBaseUrl.value) {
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
  font-size: 1.4rem;
  color: var(--text-primary);
  font-weight: 820;
}

.beta-badge {
  font-size: 0.75rem;
  background: rgba(217, 173, 88, 0.12);
  color: var(--accent-turn);
  padding: 0.2rem 0.55rem;
  border-radius: var(--radius-pill);
  font-weight: 850;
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
  font-size: 0.85rem;
  color: var(--text-secondary);
  font-weight: 750;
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
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}

.clear-key-btn:hover {
  color: var(--danger);
}

.model-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.25rem;
}

.preset-chip {
  min-height: 32px;
  padding: 0.2rem 0.55rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
}

.preset-chip:hover,
.preset-chip.is-active {
  border-color: var(--accent-primary);
  color: var(--accent-primary-strong);
  background: rgba(217, 173, 88, 0.12);
}

.full-width {
  width: 100%;
}

.step-container {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding-top: 0.5rem;
  border-top: 1px dashed var(--border-subtle);
  min-width: 0;
}

.advanced-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem;
  background: var(--bg-muted);
  border: 0;
  border-radius: var(--radius-sm);
  cursor: pointer;
  user-select: none;
  transition: background 0.2s;
  font: inherit;
}

.advanced-toggle:hover {
  background: rgba(255, 255, 255, 0.08);
}

.advanced-toggle:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: 2px;
}

.toggle-text {
  min-width: 0;
  text-align: left;
  overflow-wrap: anywhere;
  font-size: 0.85rem;
  color: var(--accent-primary);
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.advanced-toggle .el-icon {
  color: var(--text-secondary);
  transition: transform 0.3s ease;
}

.advanced-toggle .el-icon.rotated {
  transform: rotate(90deg);
}

.advanced-config {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 1rem;
  background: rgba(0,0,0,0.18);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  min-width: 0;
}

.field-hint {
  margin: 0;
  font-size: 0.75rem;
  color: var(--text-tertiary);
  padding-left: 2px;
}

.field-hint-error {
  color: var(--danger);
  font-weight: 650;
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

.test-btn {
  flex: 1;
}

.start-btn {
  flex: 2;
  font-weight: 800;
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
  transition: all 0.4s ease-out;
}
.slide-fade-leave-active {
  transition: all 0.3s cubic-bezier(1, 0.5, 0.8, 1);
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

  .clear-key-btn,
  .preset-chip {
    min-height: 44px;
  }
}
</style>
