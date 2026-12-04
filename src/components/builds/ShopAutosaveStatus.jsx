import { Button } from "@/components/ui/button";

export default function ShopAutosaveStatus({ editor }) {
  if (!editor.status) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 print:hidden">
      <span role="status">{editor.status}{editor.isError && editor.deviceCopy ? " • Edits kept on this device" : ""}</span>
      {editor.isError && !editor.isConflict && (
        <Button type="button" size="sm" variant="ghost" onClick={() => editor.save(true)}>Retry save</Button>
      )}
      {editor.isError && editor.isConflict && (
        <Button type="button" size="sm" variant="ghost" onClick={editor.review}>Keep server versions of conflicting fields</Button>
      )}
    </div>
  );
}

