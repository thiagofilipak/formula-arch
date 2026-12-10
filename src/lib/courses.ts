import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/** As matérias da plataforma. O id é o que fica no banco (semesters.course). */
export const COURSES = [
  { id: "historia", name: "história da arquitetura", short: "história" },
  { id: "brasileira", name: "arquitetura brasileira", short: "brasileira" },
] as const;

export type CourseId = (typeof COURSES)[number]["id"];
export const DEFAULT_COURSE: CourseId = "historia";

const KEY = "arquiztetura-course";
const isCourse = (value: unknown): value is CourseId => COURSES.some((c) => c.id === value);

export const courseName = (id: CourseId) => COURSES.find((c) => c.id === id)!.name;

/**
 * Matéria escolhida: a do endereço (#/?materia=brasileira, útil para o telão e para links),
 * senão a última escolhida neste navegador, senão a padrão.
 */
export function useCourse() {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("materia");
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    // Sem localStorage (aba anônima, por exemplo): fica com o endereço ou a padrão.
  }
  const course: CourseId = isCourse(fromUrl) ? fromUrl : isCourse(stored) ? stored : DEFAULT_COURSE;

  const setCourse = useCallback(
    (next: CourseId) => {
      try {
        localStorage.setItem(KEY, next);
      } catch {
        // Ignora: a escolha só não fica lembrada.
      }
      // Sempre no endereço: muda a URL (e a tela) mesmo quando a escolha volta para a padrão.
      setParams({ materia: next }, { replace: true });
    },
    [setParams],
  );

  return [course, setCourse] as const;
}
