# SpendIQ 1.0 — Comience aquí

**Versión:** SpendIQ 1.0.0. **Contrato de exportación:** SPENDIQ-PROMOIQ-APPROVED-PLAN v3.

**Estado:**
- El build está completo y técnicamente validado con datos sintéticos.
- El paquete está listo para **distribución controlada**.
- La **autorización corporativa formal para uso en producción está pendiente** (ver `06_Deployment/SpendIQ_1.0_Release_Approval_Checklist.md`).

## 1. Abrir la aplicación
1. Verifique la integridad del archivo (`08_Release_Control/SHA256SUMS.txt`). En Linux o macOS:

```bash
sha256sum -c SHA256SUMS.txt
```

   En Windows:

```bash
CertUtil -hashfile SpendIQ_1.0.0.html SHA256
```

2. Abra `SpendIQ_1.0.0.html` con doble clic en Google Chrome o Microsoft Edge (Chromium 110 o superior).
3. No requiere instalación, servidor ni Internet. Los archivos se procesan solo en su navegador.

## 2. Documentación
| Necesito… | Documento |
|---|---|
| Empezar en 10 minutos | `03_User_Documentation/SpendIQ_1.0_Quick_Start.pdf` |
| Usar SpendIQ como usuario comercial | `03_User_Documentation/SpendIQ_1.0_Commercial_User_Guide.pdf` |
| Entender la metodología (RGM / Finance) | `03_User_Documentation/SpendIQ_1.0_RGM_Technical_Manual.pdf` |
| Preparar los archivos de entrada | `04_Input_Templates/Input_Preparation_Instructions.md` + plantillas + diccionario |
| Instalar, distribuir o revertir | `06_Deployment/SpendIQ_1.0_Deployment_Guide.md` |
| Conocer limitaciones y riesgos | `06_Deployment/SpendIQ_1.0_Known_Limitations_and_Risk_Register.md` |
| Ver resultados de pruebas y la evaluación final | `06_Deployment/SpendIQ_1.0_Final_QA_Report.md`, `SpendIQ_1.0_Final_Release_Assessment.md` |
| Integrar con PromoIQ (futuro) | `07_Integration/` |
| Reconstruir desde el código | `02_Source/Build_Reproduction_Instructions.md` |

## 3. Tres reglas de oro
1. **Exporte el Approved Plan antes de cerrar la pestaña.** Las decisiones viven solo en la sesión.
2. **El uplift es un supuesto comercial, no un pronóstico.** SpendIQ no garantiza rentabilidad.
3. **SpendIQ apoya la decisión; no reemplaza la aprobación corporativa formal.**

Todos los ejemplos, capturas y plantillas pobladas de este paquete usan **datos ficticios**.
