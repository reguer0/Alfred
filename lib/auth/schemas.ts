import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.email("Email no válido").transform((value) => value.trim().toLowerCase()),
  password: z.string("La contraseña es obligatoria").min(8, "Mínimo 8 caracteres"),
});

export type Credentials = z.infer<typeof credentialsSchema>;
