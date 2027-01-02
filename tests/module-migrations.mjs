// Explicit feature filenames avoid collisions with other teams' migration numbers.
export function moduleMigration(name) {
  return (
    /^00[1-9]_.*\.sql$/.test(name) ||
    [
      "010_payment_operations.sql",
      "011_guest_access.sql",
      "012_gate_scanner.sql",
      "020_module_service_access.sql",
    ].includes(name)
  );
}
