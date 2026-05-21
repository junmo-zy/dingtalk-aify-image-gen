// @ts-ignore: Use the field-only entry to avoid bundling CLI dependencies from the package root.
import {
  AuthorizationType,
  FieldExecuteCode,
  FieldType,
  FormItemComponent,
  fieldDecoratorKit,
} from 'dingtalk-docs-cool-app/dist-node/module/fields/index.js';
import { existsSync, readFileSync } from 'fs';

const { t } = fieldDecoratorKit;

const API_BASE = 'https://aivip.link';
const AUTH_ID = 'aify_auth';

type DingTalkContext = {
  fetch: (url: string, options: any, authId?: string) => Promise<any>;
  baseId?: string;
  sheetId?: string;
  extensionId?: string;
  tenantId?: string;
  logID?: string;
  [key: string]: any;
};

type Attachment = {
  name?: string;
  tmp_url?: string;
  url?: string;
  [key: string]: any;
};

type ModeConfig = {
  mode: string;
  label: string;
  min: number;
  max: number;
  defaultCount: number;
  defaultAspectRatio: string;
};

type InvokeResult = {
  index: number;
  urls: string[];
  code: FieldExecuteCode;
  message?: string;
  cost?: number;
  balance?: number;
  recordId?: number;
  taskId?: string;
};

const getModeCountOptions = () => [
  ...Array.from({ length: 4 }, (_, i) => {
    const count = i + 3;
    return { key: `main_image:${count}`, title: `主图 ${count}张` };
  }),
  ...Array.from({ length: 11 }, (_, i) => {
    const count = i + 5;
    return { key: `detail_page:${count}`, title: `详情页 ${count}张` };
  }),
];

fieldDecoratorKit.setDomainList([
  'feishu.cn',
  'feishucdn.com',
  'larksuitecdn.com',
  'larksuite.com',
  'dingtalk.com',
  'dingtalkapps.com',
  'alidocs.com',
  'aliyuncs.com',
  'alicdn.com',
  'myqcloud.com',
  'aiquickdraw.com',
  '127.0.0.1',
  'aivip.link',
] as any);

const domainList = fieldDecoratorKit.getDomainList() as any[];
domainList.push(
  /(^|\.)dingtalk\.com$/i,
  /(^|\.)dingtalkapps\.com$/i,
  /(^|\.)alidocs\.com$/i,
  /(^|\.)aliyuncs\.com$/i,
  /(^|\.)alicdn\.com$/i,
  /(^|\.)myqcloud\.com$/i,
  /(^|\.)aiquickdraw\.com$/i,
);

function isLocalUrl(url: string): boolean {
  const hostname = new URL(url).hostname;
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
}

function getLocalAuthToken(): string | undefined {
  try {
    const configPath = `${process.cwd()}\\config.json`;
    if (!existsSync(configPath)) return undefined;
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    return typeof config.authorizations === 'string' ? config.authorizations : undefined;
  } catch (e: any) {
    console.error(`[localAuth] failed to read config.json: ${e?.message}`);
    return undefined;
  }
}

async function fetchWithLocalhostSupport(context: DingTalkContext, url: string, options: any, authId?: string): Promise<any> {
  if (!isLocalUrl(url)) {
    return context.fetch(url, options, authId);
  }

  const headers = { ...(options?.headers || {}) };
  const token = authId ? getLocalAuthToken() : undefined;
  if (token) headers.authorization = `Bearer ${token}`;

  const localFetchPackage = 'node-fetch';
  const localFetch = module.require(localFetchPackage);
  return localFetch(url, { ...options, headers });
}

function getSelectValue(value: any, fallback: string): string {
  if (value && typeof value === 'object' && value.value !== undefined) {
    return String(value.value || fallback);
  }
  if (value !== undefined && value !== null && String(value).trim()) {
    return String(value).trim();
  }
  return fallback;
}

function getPromptText(prompt: any): string {
  if (Array.isArray(prompt)) {
    return prompt
      .map((item: any) => {
        if (item?.type === 'text') return item.text || '';
        if (item?.type === 'url') return item.text || item.link || '';
        return item?.value || item?.text || '';
      })
      .join('')
      .trim();
  }
  if (typeof prompt === 'string') return prompt.trim();
  return String(prompt || '').trim();
}

function getReferenceImageUrls(referenceImage: any): string[] {
  const images: Attachment[] = [];
  const flatten = (value: any) => {
    if (!value) return;
    if (Array.isArray(value)) {
      value.forEach(flatten);
      return;
    }
    if (value?.tmp_url || value?.url) images.push(value);
  };

  flatten(referenceImage);
  return images.map((img) => img.tmp_url || img.url || '').filter(Boolean).slice(0, 10);
}

function getFallbackModeConfig(mode: string): ModeConfig {
  if (mode === 'detail_page') {
    return { mode: 'detail_page', label: '详情页', min: 5, max: 15, defaultCount: 5, defaultAspectRatio: '9:16' };
  }
  return { mode: 'main_image', label: '主图', min: 3, max: 6, defaultCount: 3, defaultAspectRatio: '1:1' };
}

function normalizeModeConfig(mode: string, raw: any): ModeConfig {
  const fallback = getFallbackModeConfig(mode);
  const min = Math.max(1, Number.parseInt(String(raw?.min_count ?? raw?.min ?? fallback.min), 10) || fallback.min);
  const parsedMax = Number.parseInt(String(raw?.max_count ?? raw?.max ?? fallback.max), 10) || fallback.max;
  const max = Math.max(min, parsedMax);
  const parsedDefault = Number.parseInt(String(raw?.default_count ?? raw?.defaultCount ?? fallback.defaultCount), 10) || fallback.defaultCount;
  const defaultCount = Math.max(min, Math.min(max, parsedDefault));

  return {
    mode,
    label: String(raw?.label || fallback.label),
    min,
    max,
    defaultCount,
    defaultAspectRatio: String(raw?.default_ratio || raw?.defaultAspectRatio || fallback.defaultAspectRatio),
  };
}

function normalizeImageCount(raw: string, config: ModeConfig): number {
  const parsed = parseInt(raw, 10);
  const count = Number.isFinite(parsed) ? parsed : config.defaultCount;
  return Math.max(config.min, Math.min(config.max, count));
}

function extractUrls(data: any): string[] {
  const urls: string[] = [];
  const add = (value: any) => {
    if (Array.isArray(value)) {
      value.forEach(add);
      return;
    }
    if (value && typeof value === 'object') {
      add(value.url || value.image_url || value.result_url || value.content);
      return;
    }
    if (typeof value === 'string' && value.trim() && !urls.includes(value.trim())) {
      urls.push(value.trim());
    }
  };

  add(data?.image_urls);
  add(data?.result_urls);
  add(data?.images);
  add(data?.resultUrls);
  add(data?.image_url);
  add(data?.result_url);
  add(data?.result?.images);
  add(data?.result?.resultUrls);
  add(data?.result?.result_urls);
  return urls;
}

async function runWithConcurrency<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (nextIndex < tasks.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await tasks[currentIndex]();
    }
  });
  await Promise.all(workers);
  return results;
}

function mapErrorCode(resp: any): FieldExecuteCode {
  if (resp?._fetchError) {
    const status = resp.error?.status;
    if (status === 401 || status === 403) return FieldExecuteCode.AuthorizationError;
    if (status === 429) return FieldExecuteCode.RateLimit;
    return FieldExecuteCode.Error;
  }
  if (resp?.code === 40001) return FieldExecuteCode.QuotaExhausted;
  if (resp?.code === 401 || resp?.code === 403) return FieldExecuteCode.AuthorizationError;
  if (resp?.code === 429) return FieldExecuteCode.RateLimit;
  return FieldExecuteCode.Error;
}

function getEndpoint(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname;
  } catch {
    return url;
  }
}

function summarizeApiResult(resp: any) {
  return {
    code: resp?.code,
    message: resp?.message,
    errorType: resp?._errorType,
    status: resp?.data?.status,
    taskId: resp?.data?.task_id,
    recordId: resp?.data?.record_id || resp?.data?.id,
    cost: resp?.data?.cost,
    balance: resp?.data?.balance,
    urlCount: extractUrls(resp?.data).length,
  };
}

fieldDecoratorKit.setDecorator({
  name: 'AIFY生图(主图、详情页)',
  i18nMap: {
    'zh-CN': {
      generationModeLabel: '图片生成模式',
      generationModeTooltip: '选择生成主图或详情页图片',
      modelLabel: '生成模型',
      modelTooltip: '选择用于生成图片的模型',
      promptLabel: '图片生成提示词',
      promptPlaceholder: '请输入图片生成提示词，描述你想要生成的图片',
      promptTooltip: '详细描述你想生成的图片内容，例如：一只可爱的猫咪坐在窗台上',
      referenceImageLabel: '参考图',
      referenceImageTooltip: '图片生成的参考图片，可选填（最多10张）',
      aspectRatioLabel: '宽高比',
      aspectRatioTooltip: '选择生成图片的宽高比例',
      resolutionLabel: '分辨率',
      resolutionTooltip: '选择图片分辨率，4K消耗积分翻倍',
      authorizationName: 'AIFY API 授权',
      authorizationTooltip: '请访问 https://aivip.link/dashboard/apikey 查看或生成您的 API Key。',
    },
    'en-US': {
      generationModeLabel: 'Image Mode',
      generationModeTooltip: 'Generate main images or detail page images',
      modelLabel: 'Image Model',
      modelTooltip: 'Select the image generation model',
      promptLabel: 'Image Generation Prompt',
      promptPlaceholder: 'Enter your image generation prompt',
      promptTooltip: 'Describe the image you want to generate in detail',
      referenceImageLabel: 'Reference Image',
      referenceImageTooltip: 'Optional reference images (max 10)',
      aspectRatioLabel: 'Aspect Ratio',
      aspectRatioTooltip: 'Select the aspect ratio for the generated image',
      resolutionLabel: 'Resolution',
      resolutionTooltip: 'Select image resolution. 4K costs double points',
      authorizationName: 'AIFY API Authorization',
      authorizationTooltip: 'Visit https://aivip.link/dashboard/apikey to get your API Key.',
    },
    'ja-JP': {
      generationModeLabel: '画像生成モード',
      generationModeTooltip: 'メイン画像または詳細ページ画像を選択',
      modelLabel: '生成モデル',
      modelTooltip: '画像生成モデルを選択',
      promptLabel: '画像生成プロンプト',
      promptPlaceholder: '画像生成プロンプトを入力してください',
      promptTooltip: '生成したい画像の内容を詳しく記述してください',
      referenceImageLabel: '参考画像',
      referenceImageTooltip: '画像生成の参考画像（任意、最大10枚）',
      aspectRatioLabel: 'アスペクト比',
      aspectRatioTooltip: '生成画像のアスペクト比を選択',
      resolutionLabel: '解像度',
      resolutionTooltip: '画像の解像度を選択。4Kはポイント2倍',
      authorizationName: 'AIFY API 認証',
      authorizationTooltip: 'https://aivip.link/dashboard/apikey でAPIキーを取得してください。',
    },
  },
  authorizations: {
    id: AUTH_ID,
    label: t('authorizationName'),
    type: AuthorizationType.HeaderBearerToken,
    platform: 'AUTH_93D75519438D',
    required: true,
    instructionsUrl: 'https://aivip.link/dashboard/apikey',
    tooltips: t('authorizationTooltip'),
    icon: {
      light: 'https://youke.xn--y7xa690gmna.cn/s1/2026/02/10/698acaf10b0f7.webp',
      dark: 'https://youke.xn--y7xa690gmna.cn/s1/2026/02/10/698acaf10b0f7.webp',
    },
  },
  formItems: [
    {
      key: 'generationMode',
      label: t('generationModeLabel'),
      component: FormItemComponent.SingleSelect,
      props: {
        placeholder: '请选择生成类型和数量',
        options: getModeCountOptions(),
      },
      tooltips: { title: t('generationModeTooltip') },
      validator: { required: true },
    },
    {
      key: 'model',
      label: t('modelLabel'),
      component: FormItemComponent.SingleSelect,
      props: {
        placeholder: '请选择生成模型',
        options: [
          { title: 'AIFY (较快、产品随机度较高) (80分/张)', key: 'gemini-3.1-flash-image-preview' },
          { title: 'AIFY (写实、较慢、一致性好) (80分/张)', key: 'gpt-image-2-image-to-image' },
        ],
      },
      tooltips: { title: t('modelTooltip') },
      validator: { required: true },
    },
    {
      key: 'prompt',
      label: t('promptLabel'),
      component: FormItemComponent.Textarea,
      props: {
        placeholder: t('promptPlaceholder'),
        enableFieldReference: true,
      },
      tooltips: { title: t('promptTooltip') },
      validator: { required: true },
    },
    {
      key: 'referenceImage',
      label: t('referenceImageLabel'),
      component: FormItemComponent.FieldSelect,
      props: {
        mode: 'single',
        supportTypes: [FieldType.Attachment],
      },
      tooltips: { title: t('referenceImageTooltip') },
      validator: { required: false },
    },
    {
      key: 'aspectRatio',
      label: t('aspectRatioLabel'),
      component: FormItemComponent.SingleSelect,
      props: {
        placeholder: '选择宽高比',
        options: [
          { title: '1:1', key: '1:1' },
          { title: '9:16（竖版）', key: '9:16' },
          { title: '16:9（横版）', key: '16:9' },
          { title: '4:3', key: '4:3' },
          { title: '3:4', key: '3:4' },
          { title: '3:2', key: '3:2' },
          { title: '2:3', key: '2:3' },
          { title: '5:4', key: '5:4' },
          { title: '4:5', key: '4:5' },
          { title: '21:9', key: '21:9' },
        ],
      },
      tooltips: { title: t('aspectRatioTooltip') },
      validator: { required: false },
    },
    {
      key: 'resolution',
      label: t('resolutionLabel'),
      component: FormItemComponent.SingleSelect,
      props: {
        placeholder: '请选择分辨率',
        options: [
          { title: '1K (1024px)', key: '1K' },
          { title: '2K (2048px)', key: '2K' },
          { title: '4K (4096px) - 积分×2', key: '4K' },
        ],
      },
      tooltips: { title: t('resolutionTooltip') },
      validator: { required: false },
    },
  ],
  resultType: {
    type: FieldType.Text,
  },
  execute: async (context: DingTalkContext, formData: Record<string, any>) => {
    const { prompt, referenceImage, aspectRatio, resolution, generationMode, model } = formData;

    function debugLog(arg: any) {
      console.log(JSON.stringify({ arg, logID: context.logID }), '\n');
    }

    const apiFetch = async (url: string, init: any, authId: string) => {
      const endpoint = getEndpoint(url);
      debugLog({ '===20.1 api request': { endpoint, method: init?.method || 'GET', authId } });
      try {
        const res = await fetchWithLocalhostSupport(context, url, init, authId);
        const resText = await res.text();
        const baseResponseLog = { endpoint, status: res.status, ok: res.ok, bodyLength: resText.length };

        if (!res.ok) {
          debugLog({ '===20.2 api response': { ...baseResponseLog, errorType: 'HTTP_ERROR' } });
          return { code: -1, error: { status: res.status, statusText: res.statusText }, _fetchError: true, _errorType: 'HTTP_ERROR' };
        }
        if (!resText || resText.trim().length === 0) {
          debugLog({ '===20.2 api response': { ...baseResponseLog, errorType: 'EMPTY_RESPONSE' } });
          return { code: -1, error: { message: '响应体为空' }, _fetchError: true, _errorType: 'EMPTY_RESPONSE' };
        }
        if (resText.trim().startsWith('<')) {
          debugLog({ '===20.2 api response': { ...baseResponseLog, errorType: 'HTML_RESPONSE' } });
          return { code: -1, error: { message: '响应为HTML非JSON' }, _fetchError: true, _errorType: 'HTML_RESPONSE' };
        }

        const parsed = JSON.parse(resText);
        debugLog({ '===20.2 api response': { ...baseResponseLog, ...summarizeApiResult(parsed) } });
        return parsed;
      } catch (e: any) {
        debugLog({ '===20.3 api exception': { endpoint, error: e?.message || String(e) } });
        return { code: -1, error: { message: e?.message || String(e) }, _fetchError: true, _errorType: 'NETWORK_ERROR' };
      }
    };

    const fetchModeConfig = async (mode: string): Promise<ModeConfig> => {
      const fallback = getFallbackModeConfig(mode);
      const resp = await apiFetch(`${API_BASE}/api/service/plugin-image-config`, {
        method: 'GET',
        headers: {},
      }, AUTH_ID);
      const raw = resp?.data?.modes?.[mode] || resp?.data?.suite_type_constraints?.[mode];
      if (resp?._fetchError || resp?.code !== 0 || !raw) {
        debugLog({ '===3 后台图片配置读取失败，使用本地兜底': { mode, fallback, response: resp?.message || resp?.error?.message || resp?._errorType } });
        return fallback;
      }
      return normalizeModeConfig(mode, raw);
    };

    try {
      debugLog({
        '===1 插件启动': {
          baseId: context.baseId,
          sheetId: context.sheetId,
          extensionId: context.extensionId,
          tenantId: context.tenantId,
        },
      });

      const promptText = getPromptText(prompt);
      if (!promptText) {
        debugLog({ '===2 配置错误': '图片生成提示词为空' });
        return {
          code: FieldExecuteCode.Success,
          data: '图片生成提示词不能为空，请在配置中填写图片生成提示词',
        };
      }

      const referenceImageUrls = getReferenceImageUrls(referenceImage);
      debugLog({
        '===4 用户输入已读取': {
          promptLength: promptText.length,
          referenceCount: referenceImageUrls.length,
        },
      });

      const modeCountValue = getSelectValue(generationMode, 'main_image:3');
      const [modePart, countPart] = modeCountValue.split(':');
      const selectedMode = modePart === 'detail_page' ? 'detail_page' : 'main_image';
      const modeConfig = await fetchModeConfig(selectedMode);
      const rawImageCount = countPart || String(modeConfig.defaultCount);
      const selectedCount = normalizeImageCount(rawImageCount, modeConfig);
      const selectedModel = getSelectValue(model, 'gemini-3.1-flash-image-preview');
      const selectedAspectRatio = getSelectValue(aspectRatio, modeConfig.defaultAspectRatio);
      const selectedResolution = getSelectValue(resolution, '1K');

      debugLog({
        '===6 后端张数约束': {
          mode: selectedMode,
          label: modeConfig.label,
          min: modeConfig.min,
          max: modeConfig.max,
          defaultCount: modeConfig.defaultCount,
          rawImageCount,
          selectedCount,
          defaultAspectRatio: modeConfig.defaultAspectRatio,
        },
      });

      const invokeOne = async (index: number): Promise<InvokeResult> => {
        const genPromptResp = await apiFetch(`${API_BASE}/api/service/generate-image-prompt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_analysis_json: promptText,
            image_index: index + 1,
            total_count: selectedCount,
            aspect_ratio: selectedAspectRatio,
            resolution: selectedResolution,
            language: 'zh-cn',
            platform: 'all',
            suite_type: selectedMode,
          }),
        }, AUTH_ID);

        const promptForThisImage = genPromptResp?.data?.prompt;
        if (!promptForThisImage) {
          const errMsg = genPromptResp?.message || genPromptResp?.error?.message || '生成图片Prompt失败';
          debugLog({ '===7.1 生成Prompt失败': { index: index + 1, message: errMsg, response: summarizeApiResult(genPromptResp) } });
          return { index, urls: [], code: FieldExecuteCode.Error, message: errMsg };
        }

        debugLog({ '===7 生成Prompt成功': { index: index + 1, promptLength: String(promptForThisImage).length } });

        const isFastModel = selectedModel === 'gemini-3.1-flash-image-preview';
        const serviceCode = isFastModel ? 'image_nanobanana' : 'GPT2图像生成';
        const invokeUrl = isFastModel
          ? `${API_BASE}/api/service/invoke`
          : `${API_BASE}/api/interface/${encodeURIComponent('GPT2图像生成')}/invoke`;
        const requestBody: any = {
          service_code: serviceCode,
          params: {
            prompt: promptForThisImage,
            resolution: selectedResolution,
            aspect_ratio: selectedAspectRatio,
            model: selectedModel,
            image_count: 1,
            n: 1,
            generation_mode: selectedMode,
            suite_type: selectedMode,
            output_format: 'png',
          },
        };

        if (referenceImageUrls.length > 0) {
          requestBody.params.image_input = referenceImageUrls;
        }

        debugLog({
          '===8 图片生成请求参数': {
            index: index + 1,
            total: selectedCount,
            service_code: requestBody.service_code,
            mode: selectedMode,
            model: selectedModel,
            promptLength: String(promptForThisImage).length,
            resolution: selectedResolution,
            aspect_ratio: selectedAspectRatio,
            referenceCount: referenceImageUrls.length,
          },
        });

        let invokeResp: any = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (attempt > 0) {
            await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
          }

          invokeResp = await apiFetch(invokeUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
          }, AUTH_ID);

          debugLog({ [`===9 invoke响应#${index + 1}-${attempt + 1}`]: summarizeApiResult(invokeResp) });

          const isRetryableError = invokeResp?._fetchError || invokeResp?.code === 40002 || invokeResp?.code === 50000;
          if (!isRetryableError) break;
        }

        if (invokeResp?._fetchError || invokeResp?.code !== 0 || !invokeResp?.data) {
          const message = invokeResp?.message || invokeResp?.error?.message || '调用失败';
          debugLog({ '===9.1 invoke失败': { index: index + 1, code: invokeResp?.code, message } });
          return { index, urls: [], code: mapErrorCode(invokeResp), message };
        }

        const directUrls = extractUrls(invokeResp.data);
        const status = invokeResp.data.status;
        if ((status === 'completed' || status === 'success') && directUrls.length > 0) {
          return {
            index,
            urls: directUrls,
            code: FieldExecuteCode.Success,
            cost: Number(invokeResp.data.cost || 0),
            balance: Number(invokeResp.data.balance || 0),
            recordId: invokeResp.data.record_id,
            taskId: invokeResp.data.task_id,
          };
        }

        if (status === 'failed') {
          const message = invokeResp.data.error_msg || invokeResp.data.error_message || '生成失败';
          debugLog({ '===9.2 invoke返回失败状态': { index: index + 1, message } });
          return { index, urls: [], code: FieldExecuteCode.Error, message };
        }

        const taskId = invokeResp.data.task_id;
        if (!taskId) {
          debugLog({ '===9.3 invoke未返回任务ID': { index: index + 1, status, response: summarizeApiResult(invokeResp) } });
          return { index, urls: [], code: FieldExecuteCode.Error, message: '任务ID为空' };
        }

        debugLog({ [`===10 开始轮询#${index + 1}`]: { taskId, currentStatus: status } });

        const maxAttempts = 120;
        const pollInterval = 3000;
        for (let i = 0; i < maxAttempts; i++) {
          if (i > 0) {
            await new Promise((resolve) => setTimeout(resolve, pollInterval));
          }

          const taskResp = await apiFetch(`${API_BASE}/api/service/task/${taskId}`, {
            method: 'GET',
            headers: {},
          }, AUTH_ID);

          if (taskResp?._fetchError) {
            debugLog({ [`===11 轮询#${index + 1}-${i + 1}网络错误`]: taskResp.error });
            continue;
          }

          if (taskResp?.code !== 0 || !taskResp?.data) {
            debugLog({ [`===12 轮询#${index + 1}-${i + 1}响应异常`]: { code: taskResp?.code } });
            continue;
          }

          const taskStatus = taskResp.data.status;
          if (taskStatus === 'completed' || taskStatus === 'success') {
            const urls = extractUrls(taskResp.data);
            if (urls.length > 0) {
              debugLog({ [`===13 轮询成功#${index + 1}`]: { urlCount: urls.length, cost: taskResp.data.cost, attempt: i + 1 } });
              return {
                index,
                urls,
                code: FieldExecuteCode.Success,
                cost: Number(taskResp.data.cost || 0),
                balance: Number(taskResp.data.balance || 0),
                recordId: taskResp.data.id,
                taskId: taskResp.data.task_id,
              };
            }
            debugLog({ [`===13.1 任务完成但无图片URL#${index + 1}`]: { response: summarizeApiResult(taskResp) } });
            return { index, urls: [], code: FieldExecuteCode.Error, message: '任务完成但未返回图片URL' };
          }

          if (taskStatus === 'failed') {
            const message = taskResp.data.error_msg || taskResp.data.error_message || '图片生成失败';
            debugLog({ [`===14.1 轮询失败#${index + 1}`]: { message, response: summarizeApiResult(taskResp) } });
            return { index, urls: [], code: FieldExecuteCode.Error, message };
          }

          if (i % 5 === 0) {
            debugLog({ [`===14 轮询中#${index + 1}-${i + 1}`]: { status: taskStatus, progress: taskResp.data.progress } });
          }
        }

        debugLog({ [`===14.2 轮询超时#${index + 1}`]: { taskId, maxAttempts, pollInterval } });
        return { index, urls: [], code: FieldExecuteCode.Error, message: '生成超时' };
      };

      const tasks = Array.from({ length: selectedCount }, (_, index) => () => invokeOne(index));
      const results = await runWithConcurrency(tasks, 1);

      const maxRerunRounds = 2;
      for (let rerunRound = 0; rerunRound < maxRerunRounds; rerunRound++) {
        const failedIndexes = results.filter((item) => item.urls.length === 0).map((item) => item.index);
        if (failedIndexes.length === 0) break;

        debugLog({
          '===15.1 开始补跑失败图片': {
            round: rerunRound + 1,
            failedIndexes: failedIndexes.map((index) => index + 1),
          },
        });

        const rerunTasks = failedIndexes.map((index) => () => invokeOne(index));
        const rerunResults = await runWithConcurrency(rerunTasks, 1);
        for (const rerunResult of rerunResults) {
          results[rerunResult.index] = rerunResult;
        }
      }

      const resultUrls: string[] = [];
      for (const result of results) {
        for (const url of result.urls) {
          if (!resultUrls.includes(url)) resultUrls.push(url);
        }
      }

      debugLog({
        '===15 多图生成完成': {
          requested: selectedCount,
          successUrls: resultUrls.length,
          failed: results.filter((item) => item.urls.length === 0).length,
          errors: results.filter((item) => item.urls.length === 0).map((item) => ({ index: item.index + 1, code: item.code, message: item.message })),
        },
      });

      debugLog({
        '===15.2 成功图片成本汇总': {
          successItems: results
            .filter((item) => item.urls.length > 0)
            .map((item) => ({
              index: item.index + 1,
              cost: item.cost,
              balance: item.balance,
              recordId: item.recordId,
              taskId: item.taskId,
              urlCount: item.urls.length,
            })),
          totalReturnedCost: results
            .filter((item) => item.urls.length > 0)
            .reduce((sum, item) => sum + Number(item.cost || 0), 0),
        },
      });

      if (resultUrls.length > 0) {
        const outputLabel = selectedMode === 'detail_page' ? '详情页' : '主图';
        return {
          code: FieldExecuteCode.Success,
          data: resultUrls.map((url, index) => `${outputLabel}${index + 1}：${url}`).join('\n\n'),
        };
      }

      const firstError = results.find((item) => item.code && item.code !== FieldExecuteCode.Error) || results[0];
      const errorMsg = firstError?.message || '图片生成失败，请检查配置或稍后重试';
      debugLog({ '===16 生成失败': { firstError } });
      return {
        code: FieldExecuteCode.Success,
        data: `图片生成失败：${errorMsg}`,
      };
    } catch (e: any) {
      debugLog({ '===99 未捕获异常': { message: e?.message, stack: e?.stack ? e.stack.slice(0, 500) : undefined } });
      return {
        code: FieldExecuteCode.Success,
        data: `系统异常：${e?.message || '未知错误，请联系管理员'}`,
      };
    }
  },
});

export default fieldDecoratorKit;
