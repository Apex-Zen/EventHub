import { ActionButton } from "@/components/shared/ui";

export interface CameraErrorBannerProps {
  message: string;
  onRetry: () => void;
  retryLabel?: string;
}

/**
 * Status banner shown inside the camera stage when camera initialization fails.
 */
export function CameraErrorBanner({
  message,
  onRetry,
  retryLabel = "Try camera again",
}: CameraErrorBannerProps) {
  return (
    <div className="camera-error" role="status">
      <p>{message}</p>
      <ActionButton variant="inline" onClick={onRetry}>
        {retryLabel}
      </ActionButton>
    </div>
  );
}
