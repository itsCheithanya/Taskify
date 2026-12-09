import { Body } from "@nestjs/common";
import { requestSchemas } from "../models/request-schemas.ts";

export function ValidatedBody(key: keyof typeof requestSchemas): ParameterDecorator {
  return Body({ transform: (value: unknown) => requestSchemas[key].parse(value) });
}
