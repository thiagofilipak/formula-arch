import type { CourseId } from "./courses";
import type { SessionModifier } from "./modifiers";

export type SessionStatus = "lobby" | "matchups" | "question" | "reveal" | "finished";
export type QuestionKind = "choice" | "text";

export interface Semester {
  id: string;
  name: string;
  is_active: boolean;
  course: CourseId;
  year: number;
  bimester: 1 | 2;
}

export interface Team {
  id: string;
  semester_id: string;
  name: string;
  tag: string;
  color: string;
  logo: string | null;
  bonus_points: number;
}

export interface TeamMember {
  id: string;
  team_id: string;
  email: string;
  name: string | null;
}

export interface Standing {
  team_id: string;
  name: string;
  tag: string;
  color: string;
  logo: string | null;
  points: number;
}

export interface Quiz {
  id: string;
  semester_id: string;
  title: string;
}

export interface Question {
  id: string;
  quiz_id: string;
  position: number;
  kind: QuestionKind;
  prompt: string;
  options: string[];
  correct_option: number | null;
  accepted_answers: string[];
  time_limit_seconds: number;
  max_points: number;
}

export interface LiveSession {
  id: string;
  quiz_id: string;
  status: SessionStatus;
  current_position: number | null;
  question_started_at: string | null;
  modifier: SessionModifier;
  /** Equipes desafiantes (modificador "desafiante"), fixadas ao começar. */
  challenger_ids: string[];
}

/** Pergunta como o aluno recebe: sem gabarito até o reveal. */
export interface CurrentQuestion {
  question_id: string;
  /** 1, 2, 3… mesmo que haja buracos em `position`. */
  number: number;
  total: number;
  kind: QuestionKind;
  prompt: string;
  options: string[];
  time_limit_seconds: number;
  started_at: string;
  server_now: string;
  correct_option: number | null;
  accepted_answers: string[] | null;
}

export interface Answer {
  id: string;
  session_id: string;
  question_id: string;
  team_id: string;
  answered_by: string;
  choice: number | null;
  text_answer: string | null;
  elapsed_ms: number;
  is_correct: boolean;
  points: number;
}
