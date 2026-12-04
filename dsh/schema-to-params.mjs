// JSON Schema (what the med-lab-tools package and MCP use) -> dsh's flat parameter map,
// where `required` is a boolean on each property rather than a list on the object.
// Plain JS so the test suite can import it without the dsh toolchain.
export function parameters(schema) {
  const required = schema.required ?? [];
  return Object.fromEntries(Object.entries(schema.properties ?? {})
    .map(([key, prop]) => [key, { ...prop, required: required.includes(key) }]));
}
