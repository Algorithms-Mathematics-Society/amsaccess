import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./QuestionList.module.css";

/** Questions that open on a click, as on the home page. */
export function QuestionList({ questions }: { questions: { question: string; answer: ReactNode }[] }) {
  return (
    <div className={styles.list}>
      {questions.map(({ question, answer }) => (
        <details key={question}>
          <summary>
            {question}
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <div className={styles.answer}>{answer}</div>
        </details>
      ))}
    </div>
  );
}
