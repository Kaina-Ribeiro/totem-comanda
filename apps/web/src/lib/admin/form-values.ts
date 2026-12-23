// The two plain readers of a back-office form, apart from form.ts (server-only) so
// that client code can read a form the way the Server Actions do.

export const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export const checked = (form: FormData, name: string) => form.get(name) === "on";
