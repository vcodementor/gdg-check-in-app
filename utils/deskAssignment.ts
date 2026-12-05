export type DeskRuleRow = {
  desk_id: number;
  name: string;
  rule_type: string | null;
  rule_config: unknown;
};

function firstAlpha(text: string) {
  return text.toUpperCase().match(/[A-Z]/)?.[0] ?? "";
}

function nameLetterForRule(fullName: string, ruleType: string | null) {
  const normalizedType = String(ruleType ?? "").toLowerCase();
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? "";
  const lastName = parts[parts.length - 1] ?? "";

  if (normalizedType === "last_name" || normalizedType === "last_name_letter") {
    return firstAlpha(lastName);
  }

  if (
    normalizedType === "first_name"
    || normalizedType === "first_name_letter"
    || normalizedType === "first_letter"
    || normalizedType === "name"
  ) {
    return firstAlpha(firstName || fullName);
  }

  return firstAlpha(fullName);
}

function parseRange(ruleConfig: unknown) {
  const source = (ruleConfig && typeof ruleConfig === "object")
    ? ruleConfig as Record<string, unknown>
    : {};

  const explicitFromRaw = String(source.from ?? source.start ?? source.min ?? "");
  const explicitToRaw = String(source.to ?? source.end ?? source.max ?? "");
  const explicitFrom = firstAlpha(explicitFromRaw);
  const explicitTo = firstAlpha(explicitToRaw);

  if (explicitFrom || explicitTo) {
    const joined = `${explicitFromRaw} ${explicitToRaw}`.toUpperCase();
    const letters = joined.match(/[A-Z]/g) ?? [];
    const from = explicitFrom || letters[0] || "A";
    const to = explicitTo || letters[1] || from || "Z";
    return from <= to ? { from, to } : { from: to, to: from };
  }

  const rangeRaw = String(source.range ?? source.letters ?? "").toUpperCase().trim();
  const tokens = rangeRaw.match(/[A-Z]/g) ?? [];
  if (!tokens.length) return { from: "A", to: "Z" };

  const parsed = {
    from: tokens[0] ?? "A",
    to: tokens[1] ?? tokens[0] ?? "Z",
  };

  return parsed.from <= parsed.to
    ? parsed
    : { from: parsed.to, to: parsed.from };
}

export function matchDeskByName(name: string, deskRows: DeskRuleRow[]) {
  const fallback = deskRows.find((desk) => String(desk.rule_type ?? "").toLowerCase() === "fallback") ?? deskRows[0];

  const match = deskRows.find((desk) => {
    if (String(desk.rule_type ?? "").toLowerCase() === "fallback") return false;

    const letter = nameLetterForRule(name, desk.rule_type);
    if (!letter) return false;

    const { from, to } = parseRange(desk.rule_config);
    return letter >= from && letter <= to;
  });

  return match ?? fallback;
}

export function resolveDeskForAttendee(
  attendee: { name: string; assigned_desk: number | null },
  deskRows: DeskRuleRow[],
) {
  if (attendee.assigned_desk) {
    const existing = deskRows.find((desk) => desk.desk_id === attendee.assigned_desk);
    if (existing) return existing;
  }

  return matchDeskByName(attendee.name, deskRows);
}