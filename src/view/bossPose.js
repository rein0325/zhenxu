// 始皇每個招式的姿勢：回傳 [關節 → x 旋轉（成對的是 [右, 左]）, 胸口扭轉]。戰鬥畫面與 tools/motion.html 共用
import { MOVES } from '../logic/battleLogic.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = p => p * p * (3 - 2 * p);

function crisisPose(L, t, struckT, lastKind) {
  const A = L.crisis?.atk, w = A ? clamp(A.age / A.warn, 0, 1) : 0, walk = Math.sin(t * 6);
  if (struckT < 0.3) return lastKind === 'any' ? [{ chest: 0.45, head: -0.2, arm: [-1.2, 0.4], elbow: -0.1, leg: [0.4, -0.5], knee: 0.3 }, 0.2] : [{ chest: 0.3, arm: [-1.4, 0.3], elbow: -0.1, leg: [0.3, -0.5], knee: 0.4 }, lastKind === 'left' ? -1.4 : 1.4];
  if (!A) return L.boss.moving ? [{ chest: 0.18, arm: [-0.6 - walk * 0.2, walk * 0.4], elbow: -0.35, leg: [walk * 0.45, -walk * 0.45], knee: [Math.max(0, -walk) * 0.5, Math.max(0, walk) * 0.5] }, 0] : [{ chest: 0.2, head: 0.1, arm: [-0.5, 0.1], elbow: -0.4 }, 0];
  return A.kind === 'any' ? [{ chest: -0.2, head: 0.1, arm: [-2.4 * ease(clamp(w * 2, 0, 1)), 0.2], elbow: [-0.4, -0.5], leg: [0.2, -0.3], knee: 0.2 }, 0] // 高舉直劈
    : [{ chest: 0.25, arm: [-1.35, 0.3], elbow: [-0.2, -0.5], leg: [0.2, -0.4], knee: 0.3 }, (A.kind === 'left' ? 1.4 : -1.4) * ease(clamp(w * 2, 0, 1))]; // 橫掃蓄力：劍舉在要閃開的反方向
}

export function bossPose(L, t, struckT = 9, lastKind = 'any') {
  const b = L.boss, br = Math.sin(t * 2) * 0.03, M_ = b.move && MOVES[b.move], w = M_ ? clamp(b.t / M_.warn, 0, 1) : 0, hit = M_ && b.t >= M_.warn;
  const walk = Math.sin(t * 5), stand = { chest: 0.12 + br, head: 0.15, arm: [-0.35 + br, 0.1], elbow: -0.35 };
  if (b.state === 'crisis') return crisisPose(L, t, struckT, lastKind);
  if (b.state === 'dead') return [{ body: 0, chest: 0.7, head: 0.15, arm: [-0.75, 0.2], leg: [-1.3, 0.1], knee: [1.4, 1.5] }, 0];
  if (b.state === 'bound') return [{ chest: 0.1 + Math.sin(t * 22) * 0.04, head: -0.25, arm: [-0.15, -0.15], elbow: -0.7, leg: 0, knee: 0.1 }, Math.sin(t * 17) * 0.08];
  if (b.state === 'stagger') return [{ chest: 0.6 + br * 2, head: -0.05, arm: [-0.7, -0.6], elbow: -0.2, leg: [-0.9, 0.2], knee: [1.1, 0.9], foot: [-0.2, 0] }, 0.1];
  if (b.state === 'phase' || b.state === 'taunt') return [{ chest: -0.25 + br, head: -0.3, arm: [-2.3, 0.6], elbow: [-0.4, -0.9] }, 0];
  if (b.state === 'idle' && b.moving) return [{ chest: 0.18, head: 0.05, arm: [-0.5 - walk * 0.2, walk * 0.4], elbow: -0.35, leg: [walk * 0.4, -walk * 0.4], knee: [Math.max(0, -walk) * 0.5, Math.max(0, walk) * 0.5] }, 0];
  if (b.state !== 'cast') return [b.state === 'recover' ? { chest: 0.4 + br, head: 0.2, arm: [-0.6, 0.2], elbow: -0.2, leg: [-0.3, 0.2], knee: 0.2 } : stand, 0];
  if (b.move === 'sweep') return [{ chest: 0.25, arm: [-1.35, 0.3], elbow: [-0.15, -0.5], leg: [0.2, -0.3], knee: 0.2 }, hit ? 1.5 : -1.3 * ease(w)];
  if (b.move === 'dash') return hit ? [{ chest: 0.5, head: -0.3, arm: [-1.5, 0.8], leg: [0.7, -0.8], knee: [0.2, 0.7] }, 0.5] : [{ chest: 0.35, head: -0.1, arm: [0.7, -0.6], elbow: [-1.4, -0.4], leg: [0.4, -0.6], knee: [0.6, 0.8] }, -0.6];
  if (b.move === 'leap') return hit ? [{ chest: 0.7, head: -0.4, arm: [-0.7, 0.4], leg: -0.6, knee: 1, foot: -0.4 }, 0] : b.t < 0.3 ? [{ chest: 0.5, leg: -0.6, knee: 1.1, foot: -0.5, arm: [-0.4, 0.5] }, 0] : [{ chest: -0.15, arm: [-2.3, -1], elbow: [-0.5, -0.3], leg: [-0.9, -0.3], knee: [1.3, 0.8] }, 0];
  if (b.move === 'rain') return [{ chest: -0.1 + br, head: -0.2, arm: [-0.4, -2.3 + Math.sin(t * 9) * 0.1], elbow: [-0.3, -0.3] }, 0];
  if (b.move === 'mercury') return [hit ? { chest: 0.55, head: -0.2, arm: [-0.3, -0.7], leg: [-0.7, 0.1], knee: [0.9, 0.8] } : { chest: -0.2, arm: [-0.4, -2.3], elbow: [-0.3, -0.6] }, 0];
  return [hit ? { chest: 0.25, head: 0, arm: [-1.5, 0.2], elbow: -0.05, leg: [0.2, -0.3] } : { chest: -0.2, head: -0.2, arm: [-2.3, 0.3], elbow: [-0.4, -0.1] }, 0]; // 軍陣：舉劍號令，再往前一指
}
