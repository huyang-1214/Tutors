import { useRef, useState, type ReactElement } from "react";
import { acceptedExtensions, documentTypeList, documentTypeOf } from "../../../shared/fileTypes";
import { useStrings } from "../language";

// Takes dropped or browsed files: supported ones go to onFiles, the rest are listed with their problem.
export function DropZone({ onFiles }: { onFiles(files: File[]): void }): ReactElement {
  const strings = useStrings().home.form;
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [unsupported, setUnsupported] = useState<string[]>([]);

  const acceptFiles = (files: File[]): void => {
    setUnsupported(files.filter((file) => documentTypeOf(file.name) === null).map((file) => file.name));
    const supported = files.filter((file) => documentTypeOf(file.name) !== null);
    if (supported.length > 0) onFiles(supported);
  };

  return (
    <div>
      <div
        className={dragging ? "drop-zone dragging" : "drop-zone"}
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          input.current?.click();
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          acceptFiles([...event.dataTransfer.files]);
        }}
      >
        <div className="drop-icon">📥</div>
        <div>{dragging ? strings.releaseToAdd : strings.dropHere}</div>
        <div className="muted">{strings.browse(documentTypeList)}</div>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={acceptedExtensions.join(",")}
        aria-label={strings.chooseDocuments}
        onChange={(event) => {
          acceptFiles([...(event.target.files ?? [])]);
          // So choosing the same file again still fires a change.
          event.target.value = "";
        }}
      />
      {unsupported.length > 0 && (
        <ul className="file-problems">
          {unsupported.map((name, index) => (
            <li key={index} className="problem">
              {strings.unsupported(name)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
