import { useState } from "react";
import { db } from "../lib/db/database";

/** Short names "Describe a meal" should also recognize for a recipe or custom food. Saves on leaving the box. */
export function NicknameField({ table, id, value = "" }: { table: "recipes" | "customFoods"; id: string; value?: string }) {
  const [text, setText] = useState(value);
  return (
    <label className="calendar-view__field">
      Nicknames
      <input
        value={text}
        placeholder="e.g. chili, wcc"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void db.table(table).update(id, { nicknames: text.trim() || undefined })}
      />
    </label>
  );
}
