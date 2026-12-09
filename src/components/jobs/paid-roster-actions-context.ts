import { createContext } from "react";

// Embedded rosters render their selection-aware invitation button beside the tab actions.
export const PaidRosterActionsContext = createContext<HTMLDivElement | null | undefined>(undefined);
