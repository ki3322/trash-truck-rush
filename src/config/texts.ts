import type { Rng } from '../utils/rng';
import { pick } from '../utils/rng';

/** Closing quips by how many stars the run earned (0–3). */
const LINES_BY_STARS: readonly (readonly string[])[] = [
  ['垃圾：我們明天見。', '垃圾車已離開聊天室。', '明天請早。', '恭喜！你成功把垃圾留在自己家附近。', '垃圾袋飛得很遠，你的希望也是。'],
  ['有追到幾袋，鄰居點頭肯定。', '這球很漂亮，可惜垃圾車開太快。', '恭喜！有幾袋垃圾不用再陪你一天！'],
  ['這一丟，值得全巷口鼓掌！', '台灣人的極限運動！', '垃圾車司機開始注意你了。'],
  ['垃圾車司機都認識你了！', '你不是倒垃圾，你是在創造傳奇！', '清潔隊想找你當代言人。'],
];

export function resultLine(stars: number, rng: Rng): string {
  const idx = Math.max(0, Math.min(LINES_BY_STARS.length - 1, Math.floor(stars)));
  return pick(rng, LINES_BY_STARS[idx]);
}

export const RESULT_HEADLINES: readonly string[] = ['垃圾車開走了…😭', '有追到！👍', '太強了！🔥', '巷口傳說！🏆'];

export const DISCLAIMER =
  '現實生活請勿追逐行駛中的垃圾車或拋擲垃圾。本遊戲為誇張的虛構街機玩法。';

export const HOW_TO_PLAY: readonly string[] = [
  '你用第一人稱視角，在巷子裡追著垃圾車跑！',
  '',
  '① 按 ◀ ▶ 換車道（電腦按 A / D）',
  '　閃開機車、鞋櫃和阿嬤，撞到會被甩開',
  '② 跑過粉紅色垃圾袋就會撿起來（最多 5 袋）',
  '　黃色能量飲料會讓你衝刺追上去',
  '③ 在畫面上往上滑 ↑ 把垃圾丟出去',
  '　滑越長丟越遠，左右滑可以瞄準',
  '　準星變綠＝會進，變金色＝完美！放開就丟',
  '　（電腦：按住空白鍵，準星變綠時放開）',
  '④ 每丟進一袋就會追近垃圾車一點',
  '　連續命中分數加倍，離越遠丟進分數越高',
  '　打到車頂反彈進去還有額外加分！',
  '⑤ 垃圾車會越開越快，被甩開就結束',
  '　沒有終點，看你能撐多久、拿幾分！',
];
