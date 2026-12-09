import { NotFoundException } from "@nestjs/common";

export const unavailable = () => new NotFoundException("This item is unavailable.");
