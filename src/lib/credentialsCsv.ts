import { csvCell, exactCsvCell } from "./csv.ts";

export type IssuedCredential = {
  login_id: string;
  password: string;
  display_name: string;
  user_uid: string;
};

/** Newly issued logins. The two values somebody types to sign in stay exact. */
export function credentialsCsv(rows: IssuedCredential[]): string {
  return [
    "login_id,password,display_name",
    ...rows.map((row) =>
      [
        exactCsvCell(row.login_id),
        exactCsvCell(row.password),
        csvCell(row.display_name),
      ].join(","),
    ),
  ].join("\n");
}
