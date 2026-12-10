// Shared vocabulary for stock pitches (threads with a ticker, direction and stage).

export const STAGES = [
  { id: "idea", label: "Idea" },
  { id: "researching", label: "Researching" },
  { id: "voting", label: "Voting" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "in_portfolio", label: "In portfolio" },
  { id: "closed", label: "Closed" },
];

const STAGE_BY_ID = Object.fromEntries(STAGES.map((s) => [s.id, s]));

export function stageMeta(id) {
  return STAGE_BY_ID[id] || STAGE_BY_ID.idea;
}

// The main path a pitch moves along; "rejected" branches off after voting.
export const PIPELINE = ["idea", "researching", "voting", "approved", "in_portfolio", "closed"];

export const SECTIONS = [
  { id: "thesis", label: "Thesis", hint: "Why is the market wrong about this stock?" },
  { id: "risks", label: "Risks", hint: "What would prove the thesis wrong?" },
  { id: "catalysts", label: "Catalysts", hint: "What events could close the gap, and when?" },
  { id: "valuation", label: "Valuation", hint: "What is it worth, and what's the upside?" },
];

export const VOTE_CHOICES = [
  { id: "buy", label: "Buy" },
  { id: "hold", label: "Hold" },
  { id: "pass", label: "Pass" },
];

export const canEditFund = (role) => ["owner", "admin", "editor"].includes(role);
export const canAdminFund = (role) => ["owner", "admin"].includes(role);
