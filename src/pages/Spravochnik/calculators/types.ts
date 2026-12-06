/** Замены в тексте запроса в Лабораторию: [что заменить (например «{L}»), чем] */
export type LabVars = [string, string][];

export type CalcProps = {
  /** Калькулятор сообщает значения для готового запроса в Лабораторию */
  onLabVars?: (vars: LabVars) => void;
};
