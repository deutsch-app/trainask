import { useState } from "react";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { useT } from "../../ui/T.tsx";
import { install, isOtherIOSBrowser, useInstall } from "./install.ts";

export function InstallButton({ className }: { className?: string }) {
  const t = useT(), { way } = useInstall(), [steps, setSteps] = useState(false);
  if (way === "none") return null;
  return (
    <>
      <Button look="link" className={className} onClick={() => (way === "prompt" ? void install() : setSteps(true))}>{t("install.btn")}</Button>
      {steps && <Dialog title={t("install.aria")} onClose={() => setSteps(false)}><p>{t(isOtherIOSBrowser() ? "install.iosOther" : "install.ios")}</p></Dialog>}
    </>
  );
}
