import {
  type Campaign,
  type Template,
  type Settings,
  type Job,
  type Reaction,
  type Person,
  type Course,
} from "./model";
import type { conversions } from "./analytics";
export type Dashboard = {
  course: Course;
  settings: Settings;
  templates: Template[];
  campaigns: Campaign[];
  people: (Person & {
    email: string;
    eligible: boolean;
    reason: string;
    consent: boolean;
  })[];
  jobs: Job[];
  events: Reaction[];
  sales: ReturnType<typeof conversions>;
  configured: boolean;
  stopped?: boolean;
  windowCounts?: { sent: number; hard: number };
  live: boolean;
  testEmail: string;
  revision: string | null;
};
