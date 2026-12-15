
/**
 * Parses API error responses into a consumer-friendly message.
 * Backend error shape: { success: false, message: "...", errors: [{ field, message }] }
 */
export const getApiErrorMessage = (
  error,
  fallback = "An unexpected error occurred."
) => {
  if (!error) return fallback;

  const data = error.response?.data;

  if (data) {
    const fieldErrors = Array.isArray(data.errors)
      ? data.errors.filter((item) => item?.message)
      : [];
    const baseMessage = data.message || fieldErrors[0]?.message || fallback;

    if (
      fieldErrors.length > 0 &&
      fieldErrors[0].message &&
      !baseMessage.includes(fieldErrors[0].message)
    ) {
      return `${baseMessage} ${fieldErrors[0].message}`;
    }

    return baseMessage;
  }

  if (typeof error === "string") {
    return error;
  }

  return error.message || fallback;
};

export const getApiFieldErrors = (error) => {
  const errors = error?.response?.data?.errors;

  if (!Array.isArray(errors)) {
    return [];
  }

  return errors
    .filter((item) => item?.message)
    .map((item) => ({
      field: item.field,
      message: item.message,
    }));
};
