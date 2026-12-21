/** アップロードする写真1枚の上限（バケットの file_size_limit と合わせる） */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** 保存する写真の長辺（px） */
export const IMAGE_MAX_EDGE = 2560;
/** 一覧用サムネイルの長辺（px） */
export const THUMBNAIL_MAX_EDGE = 640;
/** ブラウザで縮小するときの目標サイズ（Vercel の4.5MB制限に本体＋サムネイルが収まるように） */
export const UPLOAD_TARGET_BYTES = 3.5 * 1024 * 1024;
