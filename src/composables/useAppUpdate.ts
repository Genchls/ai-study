/**
 * PWA 版本更新提示。
 *
 * Service Worker 更新是「静默」的：线上发布了新版本，用户下次打开时
 * 页面可能还在跑旧代码，要等到下一次刷新才生效。没有提示的话，
 * 家长会以为改了没生效。
 */

import { ref } from 'vue'

/** 有新版本待生效 */
export const needRefresh = ref(false)
/** 已缓存完成，可以离线使用 */
export const offlineReady = ref(false)

export function useAppUpdate() {
  return { needRefresh, offlineReady }
}
