import { Sheet } from "../Sheet";

export function StatusInfo({ onClose }: { onClose: () => void }) {
  return (
  <Sheet onClose={onClose}>
    <div className="ds__info">
      <h2>How daily status works</h2>
      <p className="muted">A 0-100 score from six parts. Anything you haven't logged is left out and the rest rescale, never counted as zero.</p>
      <ul>
        <li>Sleep 25%: duration against your target, plus how rested you felt.</li>
        <li>Nutrition 20%: protein against your goal. Today is judged against a pace until 9 PM.</li>
        <li>Training 18%: sessions in the last 7 days, plus volume against recent weeks.</li>
        <li>Recovery 15%: cardio and sauna days against your weekly goals.</li>
        <li>Strength 12%: 30-day change in your total, plus distance to the 1000 lb club.</li>
        <li>Consistency 10%: logging food and weight, plus progress toward your goal mode.</li>
      </ul>
      <p className="muted">If Sleep or Nutrition scores under 50, the day is capped at 70. Under 50 is Poor, 50-74 Fair, 75-89 Good, 90+ Excellent. With under half the weight logged you see "Not enough data".</p>
    </div>
  </Sheet>
  );
}
