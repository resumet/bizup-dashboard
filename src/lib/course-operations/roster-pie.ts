const colors = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#0891b2", "#4f46e5", "#ca8a04"];

export function rosterPieColor(index: number) {
  return colors[index % colors.length];
}

export function rosterPieGradient(items: { people: number }[], total: number) {
  if (!total) return "none";
  let cumulative = 0;
  const stops = items.map(({ people }, index) => {
    const start = cumulative;
    cumulative += people;
    const color = rosterPieColor(index);
    return `${color} ${start / total * 100}%, ${color} ${cumulative / total * 100}%`;
  });
  return `conic-gradient(${stops.join(", ")})`;
}
