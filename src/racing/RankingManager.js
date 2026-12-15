/**
 * ASPHALT ROYAL — Live Race Ranking & Elimination Sorter
 */

export class RankingManager {
  /**
   * Computes sorted standings: finished racers first (by finishTimeMs),
   * then active racers (by totalProgress descending), then eliminated racers last.
   */
  computeRankings(vehicles, mode = 'QUICK_RACE') {
    const sorted = [...vehicles].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;

      if (mode === 'STUNT_RACE') {
        // Blend progress + stunt score so stunts genuinely matter!
        const scoreA = a.totalProgress * 1200 + (a.totalStuntScore || 0);
        const scoreB = b.totalProgress * 1200 + (b.totalStuntScore || 0);
        return scoreB - scoreA;
      }

      if (a.finished && b.finished) {
        return (a.finishTimeMs || Infinity) - (b.finishTimeMs || Infinity);
      }
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return (b.totalProgress || 0) - (a.totalProgress || 0);
    });

    return sorted.map((v, idx) => ({
      rank: idx + 1,
      vehicle: v,
      id: v.id,
      name: v.name,
      isPlayer: v.isPlayer,
      eliminated: v.eliminated,
      finished: v.finished,
      stuntScore: v.totalStuntScore || 0
    }));
  }

  getPlayerRank(vehicles, mode = 'QUICK_RACE') {
    const rankings = this.computeRankings(vehicles, mode);
    const entry = rankings.find((r) => r.isPlayer);
    return entry ? entry.rank : 1;
  }
}
