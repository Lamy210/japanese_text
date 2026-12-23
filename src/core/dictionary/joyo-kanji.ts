/**
 * 常用漢字 (2,136字) のデータ。
 *
 * 外部パッケージ `joyo-kanji` (MIT) をそのまま利用する。
 * データは常用漢字表 (平成22年内閣告示第2号) を元にした公開リストで、
 * 重複・複数文字の要素がないことはテストで固定している。
 */

import joyoData from 'joyo-kanji'

/** 常用漢字の集合 (2,136字) */
export const JOYO_KANJI: ReadonlySet<string> = new Set(joyoData.kanji)

/**
 * 常用漢字か判定する。
 *
 * @param char - 判定する1文字 (BMPの漢字を想定)
 * @returns 常用漢字表に含まれる場合 true
 */
export function isJoyoKanji(char: string): boolean {
  return JOYO_KANJI.has(char)
}
