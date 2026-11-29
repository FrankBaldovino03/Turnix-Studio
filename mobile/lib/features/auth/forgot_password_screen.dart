import 'package:flutter/material.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _emailCtrl = TextEditingController();
  final _codeCtrl = TextEditingController();
  final _passCtrl = TextEditingController();

  int _step = 1; // 1 = correo, 2 = código OTP, 3 = nueva clave
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _emailCtrl.dispose();
    _codeCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _next() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final email = _emailCtrl.text.trim().toLowerCase();

    if (_step == 1) {
      final res = await ApiClient.post(
        '/api/auth/olvide-clave',
        withAuth: false,
        body: {'email': email},
      );
      if (!mounted) return;
      setState(() {
        _busy = false;
        if (res.ok) {
          _step = 2;
        } else {
          _error = res.error ?? 'No se encontró una cuenta con ese correo.';
        }
      });
    } else if (_step == 2) {
      final res = await ApiClient.post(
        '/api/auth/verificar-codigo-clave',
        withAuth: false,
        body: {'email': email, 'codigo': _codeCtrl.text.trim()},
      );
      if (!mounted) return;
      setState(() {
        _busy = false;
        if (res.ok) {
          _step = 3;
        } else {
          _error = res.error ?? 'Código incorrecto o expirado.';
        }
      });
    } else {
      final res = await ApiClient.post(
        '/api/auth/restablecer-clave',
        withAuth: false,
        body: {
          'email': email,
          'codigo': _codeCtrl.text.trim(),
          'nuevaPassword': _passCtrl.text,
        },
      );
      if (!mounted) return;
      setState(() => _busy = false);
      if (res.ok) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Contraseña actualizada. Ya puedes iniciar sesión.')),
        );
        Navigator.pop(context);
      } else {
        setState(() => _error = res.error ?? 'No se pudo actualizar la contraseña.');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: TurnixTheme.petrol,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        foregroundColor: Colors.white,
        title: const Text('Recuperar contraseña'),
      ),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.06),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    _step == 1
                        ? 'Paso 1: Ingresa tu correo'
                        : (_step == 2
                            ? 'Paso 2: Código de 6 dígitos'
                            : 'Paso 3: Nueva contraseña'),
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (_step == 1)
                    TextField(
                      controller: _emailCtrl,
                      keyboardType: TextInputType.emailAddress,
                      style: const TextStyle(color: Colors.white),
                      decoration: InputDecoration(
                        labelText: 'Correo registrado',
                        labelStyle: TextStyle(color: Colors.white.withValues(alpha: 0.75)),
                        fillColor: Colors.black.withValues(alpha: 0.28),
                      ),
                    ),
                  if (_step == 2)
                    TextField(
                      controller: _codeCtrl,
                      keyboardType: TextInputType.number,
                      style: const TextStyle(color: Colors.white),
                      decoration: InputDecoration(
                        labelText: 'Código enviado al correo',
                        labelStyle: TextStyle(color: Colors.white.withValues(alpha: 0.75)),
                        fillColor: Colors.black.withValues(alpha: 0.28),
                      ),
                    ),
                  if (_step == 3)
                    TextField(
                      controller: _passCtrl,
                      obscureText: true,
                      style: const TextStyle(color: Colors.white),
                      decoration: InputDecoration(
                        labelText: 'Nueva contraseña',
                        labelStyle: TextStyle(color: Colors.white.withValues(alpha: 0.75)),
                        fillColor: Colors.black.withValues(alpha: 0.28),
                      ),
                    ),
                  if (_error != null) ...[
                    const SizedBox(height: 10),
                    Text(_error!, style: const TextStyle(color: Color(0xFFFECACA), fontSize: 13)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : _next,
                    style: FilledButton.styleFrom(backgroundColor: const Color(0xFF0EA5E9)),
                    child: _busy
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : Text(_step == 3 ? 'Guardar nueva clave' : 'Continuar'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
