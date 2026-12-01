export interface FieldError {
  field: string;
  code: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors?: FieldError[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function invalidField(
  field: string,
  message: string,
  code = "VALIDATION_ERROR",
): ApiError {
  return new ApiError(400, code, "The request contains invalid fields.", [
    { field, code, message },
  ]);
}
