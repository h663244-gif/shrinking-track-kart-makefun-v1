// cup-progression.js — championship structure across all 60 cups. Every
// race awards points by finishing position, the table accumulates across
// cups, and the settlement screen shows where the championship stands and
// which shrinking track comes next.

export const POINTS_BY_POSITION = [25, 18, 15, 12, 10, 8, 6, 4];
export const TROPHY_NAMES = [
  'Shrinkdown Champion', 'Ghost-Outline Ace', 'Kerbside Royalty',
  'Lap-Three Survivor', 'Grid Regular',
];

export function createChampionship(catalog, roster) {
  const points = new Map();
  points.set('player', 0);
  for (const rival of roster) points.set(rival.id, 0);
  return {
    cupIndex: 0,
    totalCups: catalog.length,
    points,
    racesCompleted: 0,
    playerWins: 0,
    playerPodiums: 0,
    bestPlayerPosition: null,
    history: [],
  };
}

// Award points for a finished race. `standings` is karts in finishing
// order; returns rows with points earned and championship totals.
export function awardRacePoints(championship, standings, cupName) {
  const rows = standings.map((kart, index) => {
    const earned = POINTS_BY_POSITION[index] ?? 0;
    const id = kart.isPlayer ? 'player' : kart.definition.id;
    championship.points.set(id, (championship.points.get(id) ?? 0) + earned);
    return {
      kart,
      position: index + 1,
      pointsEarned: earned,
      championshipPoints: championship.points.get(id),
    };
  });
  const playerRow = rows.find((row) => row.kart.isPlayer);
  championship.racesCompleted += 1;
  if (playerRow.position === 1) championship.playerWins += 1;
  if (playerRow.position <= 3) championship.playerPodiums += 1;
  championship.bestPlayerPosition = championship.bestPlayerPosition === null
    ? playerRow.position
    : Math.min(championship.bestPlayerPosition, playerRow.position);
  championship.history.push({
    cupIndex: championship.cupIndex,
    cupName,
    playerPosition: playerRow.position,
    winnerName: standings[0].definition.name,
  });
  return rows;
}

// Championship table sorted by points, for the settlement screen.
export function championshipTable(championship, roster, playerDefinition, limit = 8) {
  const entries = [{
    id: 'player',
    name: playerDefinition.name,
    colour: playerDefinition.bodyColour,
    points: championship.points.get('player') ?? 0,
    isPlayer: true,
  }];
  for (const rival of roster) {
    const points = championship.points.get(rival.id) ?? 0;
    if (points > 0) {
      entries.push({
        id: rival.id, name: rival.name, colour: rival.bodyColour, points, isPlayer: false,
      });
    }
  }
  entries.sort((a, b) => b.points - a.points);
  const playerRank = entries.findIndex((entry) => entry.isPlayer) + 1;
  return { rows: entries.slice(0, limit), playerRank, totalScorers: entries.length };
}

export function advanceToNextCup(championship) {
  championship.cupIndex = (championship.cupIndex + 1) % championship.totalCups;
  return championship.cupIndex;
}

export function championshipHeadline(championship) {
  if (championship.racesCompleted === 0) return 'The shrinking championship begins';
  if (championship.playerWins >= 5) return TROPHY_NAMES[0] + ' pace';
  if (championship.playerPodiums >= 3) return TROPHY_NAMES[1] + ' pace';
  return `Cup ${Math.min(championship.cupIndex + 1, championship.totalCups)} of ${championship.totalCups} — every lap shrinks`;
}
