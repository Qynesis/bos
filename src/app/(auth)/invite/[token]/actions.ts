"use server";
import { runAction } from "@/platform/action";
import { acceptInvitation } from "@/modules/employees/service";
import { AppError } from "@/platform/errors";

export async function acceptInviteAction(token: string, form: FormData) {
  return runAction(async () => {
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) {
      throw new AppError("The two passwords don't match.", "INVALID", { confirm: "Type the same password again." });
    }
    return acceptInvitation({ token, name: String(form.get("name") ?? ""), password });
  }, "Account created");
}
