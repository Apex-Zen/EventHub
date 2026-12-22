import { readFileSync } from "node:fs";
import { openGuestStore } from "../lib/server/guest-store.mjs";

const [command, argument, pass] = process.argv.slice(2);
const store = openGuestStore();
try {
  if (command === "issue" && argument) {
    const details = JSON.parse(readFileSync(argument,"utf8"));
    console.log("/r/" + store.issue(details));
  } else if (command === "report" && argument) {
    console.table(store.report(argument));
  } else if (command === "admit" && argument && pass) {
    const accepted = store.admit(argument,pass);
    console.log(accepted ? "Admitted" : "Entry denied");
    if (!accepted) process.exitCode = 1;
  } else {
    throw new Error("Expected issue <file>, report <eventId> or admit <eventId> <pass>");
  }
} finally {
  store.close();
}
