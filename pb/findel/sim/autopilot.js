// Plays the airport through the public interface only: menu background, balance bots, tests.

/** `react` seconds before it answers, `wrong` share of careless answers, `skip` wants it never answers. Call it a few times per second. */
export function createAutopilot({ react = 1, spread = 0, wrong = 0, skip = [], random = () => 0.5 } = {}) {
  const seen = new Map();
  return function play(sim) {
    const { state } = sim;
    for (const event of state.events) if (event.plane === null && !event.solving && !skip.includes("fix") && ripe(`e${event.id}`)) sim.command({ type: "fix", event: event.id });
    for (const plane of state.planes) {
      if (!plane.want || skip.includes(plane.want) || !ripe(`${plane.id}${plane.want}`)) continue;
      const careless = random() < wrong;
      if (plane.want === "takeoff" && plane.risky && !careless) continue;               // waits for a real gap
      if (plane.want === "stand" && careless) {
        const options = sim.standOptions(plane.id);
        sim.command({ type: "stand", plane: plane.id, stand: options[Math.floor(random() * options.length)] });
      } else sim.command({ type: "want", plane: plane.id });
      seen.delete(`${plane.id}${plane.want}`);
    }
    function ripe(key) {
      if (!seen.has(key)) seen.set(key, state.t + react + spread * random());
      return state.t >= seen.get(key);
    }
  };
}
