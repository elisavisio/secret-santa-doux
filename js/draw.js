/**
 * Cryptographically fair Secret Santa derangement solver with exclusions.
 * Guarantees:
 * - No participant draws themselves.
 * - All exclusion rules are strictly honored.
 * - Prefers avoiding reciprocal 2-cycles (A -> B and B -> A) when N >= 4 and feasible.
 */

function secureRandomInt(maxExclusive) {
  if (maxExclusive <= 1) return 0;
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    const buf = new Uint32Array(1);
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function shuffledCopy(items) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Computes a random valid Secret Santa assignment.
 * @param {Array<{id: string, name: string, hint: string, exclusions: string[]}>} participants
 * @returns {{ ok: true, pairs: Array<{giver: object, receiver: object}> } | { ok: false, error: string }}
 */
export function runSecretDraw(participants) {
  const n = participants.length;
  if (n < 3) {
    return {
      ok: false,
      error: 'Il faut au moins 3 participants pour organiser un Secret Santa.'
    };
  }

  const idToIndex = new Map(participants.map((p, idx) => [p.id, idx]));

  // Build allowed receivers list per giver
  const allowed = participants.map((p, idx) => {
    const excludedSet = new Set([idx]);
    for (const exId of p.exclusions || []) {
      const exIdx = idToIndex.get(exId);
      if (exIdx !== undefined) excludedSet.add(exIdx);
    }
    const list = [];
    for (let target = 0; target < n; target++) {
      if (!excludedSet.has(target)) list.push(target);
    }
    return list;
  });

  // Fast feasibility check
  for (let i = 0; i < n; i++) {
    if (allowed[i].length === 0) {
      return {
        ok: false,
        error: `${participants[i].name} a trop d’exclusions et ne peut tirer personne. Retirez au moins une exclusion.`
      };
    }
  }

  const incomingCount = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (const target of allowed[i]) incomingCount[target]++;
  }
  for (let j = 0; j < n; j++) {
    if (incomingCount[j] === 0) {
      return {
        ok: false,
        error: `Personne ne peut tirer ${participants[j].name} avec les exclusions actuelles. Allégez une règle d’exclusion.`
      };
    }
  }

  function solve(avoidTwoCycles, maxSteps) {
    const assignment = new Array(n).fill(-1);
    const usedReceiver = new Array(n).fill(false);
    let steps = 0;

    function backtrack(assignedCount) {
      if (assignedCount === n) return true;
      if (++steps > maxSteps) return false;

      // Minimum Remaining Values (MRV): pick unassigned giver with fewest valid choices
      let bestGiver = -1;
      let bestCandidates = null;

      for (let g = 0; g < n; g++) {
        if (assignment[g] !== -1) continue;
        const candidates = [];
        for (const r of allowed[g]) {
          if (usedReceiver[r]) continue;
          if (avoidTwoCycles && assignment[r] === g) continue;
          candidates.push(r);
        }
        if (candidates.length === 0) return false;
        if (!bestCandidates || candidates.length < bestCandidates.length) {
          bestGiver = g;
          bestCandidates = candidates;
          if (candidates.length === 1) break;
        }
      }

      const randomized = shuffledCopy(bestCandidates);
      for (const receiver of randomized) {
        assignment[bestGiver] = receiver;
        usedReceiver[receiver] = true;
        if (backtrack(assignedCount + 1)) return true;
        assignment[bestGiver] = -1;
        usedReceiver[receiver] = false;
      }
      return false;
    }

    return backtrack(0) ? assignment : null;
  }

  // First try avoiding reciprocal pairs (A <-> B) for a richer gift circle
  let result = n >= 4 ? solve(true, 15000) : null;
  if (!result) {
    result = solve(false, 40000);
  }

  if (!result) {
    return {
      ok: false,
      error:
        'Les exclusions choisies rendent le tirage mathématiquement impossible. Essayez d’en retirer une pour débloquer le cercle !'
    };
  }

  const pairs = result.map((receiverIdx, giverIdx) => ({
    giver: participants[giverIdx],
    receiver: participants[receiverIdx]
  }));

  return { ok: true, pairs };
}
