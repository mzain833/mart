import { useRef, useState } from "react";
import {
  ImagePlus,
  LoaderCircle,
  Star,
  Trash2,
  UploadCloud,
} from "lucide-react";

import { IMAGE_ACCEPT, MAX_IMAGES } from "../utils/productForm";

import "./vendor-image-uploader.css";

/**
 * Drag-and-drop gallery for product images. The first image is the main image;
 * vendors can promote any tile to the front.
 */
export function VendorImageUploader({
  images = [],
  mainImageId,
  onSelectFiles,
  onRemove,
  onMakeMain,
  error,
  disabled = false,
  isUploading = false,
}) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (fileList) => {
    if (!fileList || fileList.length === 0) return;
    onSelectFiles?.(fileList);
  };

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  return (
    <div
      className={`vendor-image-uploader ${
        isDragging ? "is-dragging" : ""
      } ${disabled ? "is-disabled" : ""}`}
    >
      <div
        className="vendor-image-uploader__dropzone"
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="Add product images"
        aria-disabled={disabled || undefined}
        onClick={openPicker}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openPicker();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);

          if (!disabled) handleFiles(event.dataTransfer?.files);
        }}
      >
        <span className="vendor-image-uploader__dropzone-icon" aria-hidden="true">
          <UploadCloud size={22} />
        </span>

        <div className="vendor-image-uploader__dropzone-text">
          <strong>Drag images here, or browse</strong>
          <span>
            JPG, PNG, WEBP or AVIF · up to 5 MB each · {MAX_IMAGES} images
            maximum
          </span>
        </div>

        <span className="vendor-image-uploader__count">
          {images.length}/{MAX_IMAGES}
        </span>
      </div>

      <input
        ref={inputRef}
        id="vendor-product-images"
        type="file"
        className="vendor-image-uploader__input"
        accept={IMAGE_ACCEPT}
        multiple
        disabled={disabled}
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {error && (
        <p className="nx-field-error" role="alert">
          {error}
        </p>
      )}

      {images.length > 0 ? (
        <ul className="vendor-image-uploader__grid">
          {images.map((image, index) => {
            const isMain = image.id === mainImageId || index === 0;

            return (
              <li
                className={`vendor-image-uploader__tile ${
                  isMain ? "is-main" : ""
                }`}
                key={image.id}
              >
                <div className="vendor-image-uploader__frame">
                  <img src={image.previewUrl || image.url} alt="" />

                  {isMain && (
                    <span className="vendor-image-uploader__main-badge">
                      <Star size={11} aria-hidden="true" />
                      Main image
                    </span>
                  )}

                  {image.file && (
                    <span className="vendor-image-uploader__new-badge">
                      New
                    </span>
                  )}
                </div>

                <div className="vendor-image-uploader__tile-actions">
                  <button
                    type="button"
                    className="vendor-image-uploader__tile-action"
                    onClick={() => onMakeMain?.(image.id)}
                    disabled={isMain || disabled}
                    aria-label={`Make image ${index + 1} the main image`}
                  >
                    <ImagePlus size={14} />
                    {isMain ? "Main" : "Make main"}
                  </button>

                  <button
                    type="button"
                    className="vendor-image-uploader__tile-action vendor-image-uploader__tile-action--danger"
                    onClick={() => onRemove?.(image.id)}
                    disabled={disabled}
                    aria-label={`Remove image ${index + 1}`}
                  >
                    <Trash2 size={14} />
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="vendor-image-uploader__empty">
          <ImagePlus size={15} aria-hidden="true" />
          Your first image becomes the one customers see in the catalogue.
        </p>
      )}

      {isUploading && (
        <p className="vendor-image-uploader__uploading" role="status">
          <LoaderCircle size={15} className="vendor-image-uploader__spinner" />
          Uploading your images…
        </p>
      )}
    </div>
  );
}

export default VendorImageUploader;
