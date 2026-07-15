import { z } from 'zod';

export const SOURCES = ['naver', 'airbnb', 'yanolja', 'manual'] as const;
export type Source = (typeof SOURCES)[number];

/**
 * 북마클릿이 보내는 숙소 1건.
 * 좌표가 있는 경우(네이버)와, 좌표 없이 지오코딩이 필요한 경우(에어비앤비)를 모두 허용한다.
 */
export const IncomingPlace = z.object({
  sourceId: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  url: z.string().url().max(2000).optional(),
  thumbnail: z.string().url().max(2000).optional(),
  address: z.string().max(300).optional(),

  // 좌표는 선택. 없으면 needsGeocode + geoQuery로 서버가 채운다.
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),

  // 에어비앤비: 좌표 대신 지역명을 지오코딩
  needsGeocode: z.boolean().optional(),
  geoQuery: z.string().max(200).optional(),

  priceHint: z.number().int().positive().max(100_000_000).optional(),
  memo: z.string().max(1000).optional(),
}).refine(
  // 좌표가 있거나, 지오코딩 대상이거나 — 둘 중 하나는 있어야 지도에 찍을 수 있다
  (p) => (p.lat != null && p.lng != null) || p.needsGeocode || p.geoQuery || p.address,
  { message: '좌표 또는 지역 정보가 필요합니다' },
);
export type IncomingPlace = z.infer<typeof IncomingPlace>;

export const SyncPayload = z.object({
  token: z.string().length(48),
  source: z.enum(SOURCES),
  collection: z
    .object({
      externalId: z.string().max(64).optional(),
      name: z.string().max(200).optional(),
    })
    .optional(),
  places: z.array(IncomingPlace).min(1).max(500),
});
export type SyncPayload = z.infer<typeof SyncPayload>;

export type SyncResult = {
  added: number;
  updated: number;
  skipped: number;
  geocoded?: number;
  geocodeFailed?: number;
};