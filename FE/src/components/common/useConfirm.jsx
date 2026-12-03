import React, { useCallback, useRef, useState } from "react";
import ConfirmModal from "./ConfirmModal";

/**
 * Promise based replacement for window.confirm.
 *
 *   const [confirm, confirmModal] = useConfirm();
 *   if (!(await confirm({ title, message, confirmLabel }))) return;
 *   ...
 *   return (<>{...}{confirmModal}</>);
 */
export default function useConfirm() {
  const [options, setOptions] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback(
    (opts = {}) =>
      new Promise((resolve) => {
        resolver.current = resolve;
        setOptions(opts);
      }),
    [],
  );

  const settle = (value) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  const modal = (
    <ConfirmModal
      isOpen={Boolean(options)}
      title={options?.title}
      message={options?.message}
      confirmLabel={options?.confirmLabel}
      cancelLabel={options?.cancelLabel}
      onConfirm={() => settle(true)}
      onClose={() => settle(false)}
    />
  );

  return [confirm, modal];
}
