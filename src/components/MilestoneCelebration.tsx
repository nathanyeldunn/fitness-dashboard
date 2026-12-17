const CONFETTI_COLORS = ["var(--accent)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

export function MilestoneCelebration({ milestone, total, onClose }: { milestone: number; total: number; onClose: () => void }) {
  const isClub = milestone === 1000;
  return (
    <div className="celebrate" role="dialog" aria-modal="true" aria-label="Milestone reached">
      <div className="celebrate__confetti" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <span
            key={i}
            style={{
              left: `${(i * 37) % 100}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 7) * 0.12}s`,
              animationDuration: `${2.2 + (i % 5) * 0.35}s`,
            }}
          />
        ))}
      </div>
      <div className="celebrate__card">
        <div className="celebrate__kicker">{isClub ? "Welcome to the club" : "New milestone"}</div>
        <div className="celebrate__number">{milestone.toLocaleString()} lb</div>
        <p className="celebrate__text">
          {isClub ? "Your squat, bench and deadlift now total over 1,000 lb." : `Your Big 3 total passed ${milestone.toLocaleString()} lb.`} Current total: {total.toLocaleString()} lb.
        </p>
        <p className="celebrate__text">Next target: {(milestone + 100).toLocaleString()} lb</p>
        <button type="button" className="primary" onClick={onClose}>
          Keep lifting
        </button>
      </div>
    </div>
  );
}
