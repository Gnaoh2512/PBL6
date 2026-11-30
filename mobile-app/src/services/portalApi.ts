// Port of web services/api.js apiCall + formatters, on top of the app's axios client (adds Bearer token).
import apiClient from './apiClient';

export interface ApiResult<T = any> { success: boolean; message?: string; data?: T }

export async function apiCall<T = any>(
  path: string,
  opts: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: any; params?: any; silentError?: boolean } = {},
): Promise<ApiResult<T>> {
  try {
    const res = await apiClient.request({ url: path, method: opts.method || 'GET', data: opts.body, params: opts.params });
    const payload = res.data;
    if (payload && typeof payload === 'object' && 'success' in payload) return payload as ApiResult<T>;
    return { success: true, data: payload as T };
  } catch (e: any) {
    const message = e?.response?.data?.message || e?.message || 'Có lỗi xảy ra';
    if (opts.silentError) return { success: false, message };
    throw Object.assign(new Error(message), { response: e?.response });
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const toDate = (v: any): Date | null => {
  if (v == null || v === '') return null;
  if (Array.isArray(v)) { const [y, m, d, hh = 0, mm = 0, ss = 0] = v; return new Date(y, m - 1, d, hh, mm, ss); }
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};
export const formatVND = (v: any) => `${Number(v || 0).toLocaleString('vi-VN')} ₫`;
export const formatNumber = (v: any) => Number(v || 0).toLocaleString('vi-VN');
export const formatDate = (v: any) => { const d = toDate(v); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '—'; };
export const formatTime = (v: any) => { const d = toDate(v); return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '—'; };
export const formatDateTime = (v: any) => { const d = toDate(v); return d ? `${formatTime(d)} ${formatDate(d)}` : '—'; };
export const todayISOString = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// ── room helpers (web services/api.js) ──
export const getRoomTypeName = (r: any) => r?.roomType?.typeName || r?.roomTypeName || r?.typeName || '';
export const getRoomBasePrice = (r: any) => Number(r?.roomType?.basePrice ?? r?.basePrice ?? r?.pricePerNight ?? 0);
export const getRoomTypeId = (r: any) => r?.roomType?.roomTypeId ?? r?.roomTypeId ?? '';

export const getCategoryName = (cat: any): string => (typeof cat === 'string' ? cat : cat?.categoryName || cat?.name || 'Khác');
export const getCategoryTone = (name: string): 'warning' | 'info' | 'success' | 'primary' | 'muted' => {
  const n = String(name || '').toLowerCase();
  if (/ẩm thực|đồ uống|f&b|nhà hàng/.test(n)) return 'warning';
  if (/giặt|dịch vụ phòng/.test(n)) return 'info';
  if (/spa|thư giãn/.test(n)) return 'success';
  if (/đưa đón|phương tiện/.test(n)) return 'primary';
  return 'muted';
};
