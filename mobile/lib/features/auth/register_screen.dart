import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/turnix_logo.dart';
import '../../state/app_state.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _nombreCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _ciudadCtrl = TextEditingController();
  final _telCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();

  String _vertical = 'Barbería';
  bool _aceptoTerminos = false;
  bool _aceptoPrivacidad = false;
  bool _codeSent = false;
  bool _busy = false;
  String? _error;

  static const _verticales = [
    'Barbería',
    'Salón de belleza',
    'Estudio de uñas',
    'Spa & estética',
  ];

  @override
  void dispose() {
    _nombreCtrl.dispose();
    _emailCtrl.dispose();
    _ciudadCtrl.dispose();
    _telCtrl.dispose();
    _passCtrl.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  Future<void> _sendOtp() async {
    final nombre = _nombreCtrl.text.trim();
    final email = _emailCtrl.text.trim().toLowerCase();
    final tel = _telCtrl.text.replaceAll(RegExp(r'\D'), '');
    final pass = _passCtrl.text;

    if (nombre.length < 2) {
      setState(() => _error = 'Escribe el nombre de tu negocio.');
      return;
    }
    if (!email.contains('@')) {
      setState(() => _error = 'Ingresa un correo electrónico válido.');
      return;
    }
    if (tel.length != 10) {
      setState(() => _error = 'Ingresa un celular colombiano de 10 dígitos.');
      return;
    }
    if (pass.length < 6) {
      setState(() => _error = 'La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (!_aceptoTerminos || !_aceptoPrivacidad) {
      setState(() => _error = 'Debes aceptar Términos y Política de Privacidad (Ley 1581).');
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });

    final res = await ApiClient.post(
      '/api/auth/enviar-codigo',
      withAuth: false,
      body: {'email': email, 'nombre': nombre},
    );

    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res.ok) {
        _codeSent = true;
      } else {
        _error = res.error ?? 'No se pudo enviar el código de verificación.';
      }
    });
  }

  Future<void> _verifyAndRegister() async {
    final email = _emailCtrl.text.trim().toLowerCase();
    final code = _otpCtrl.text.trim();
    if (code.length != 6) {
      setState(() => _error = 'Ingresa el código de 6 dígitos enviado a tu correo.');
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });

    final vRes = await ApiClient.post(
      '/api/auth/verificar-codigo',
      withAuth: false,
      body: {'email': email, 'codigo': code},
    );
    if (!vRes.ok) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = vRes.error ?? 'Código incorrecto o vencido.';
      });
      return;
    }

    if (!mounted) return;
    final tel = _telCtrl.text.replaceAll(RegExp(r'\D'), '');
    final err = await context.read<AppState>().registerBusiness({
      'nombre': _nombreCtrl.text.trim(),
      'email': email,
      'ciudad': _ciudadCtrl.text.trim(),
      'telefono': '+57 $tel',
      'vertical': _vertical,
      'password': _passCtrl.text,
      'aceptoTerminos': true,
      'aceptoPrivacidad': true,
    });

    if (!mounted) return;
    setState(() => _busy = false);
    if (err != null) {
      setState(() => _error = err);
    } else {
      Navigator.of(context).popUntil((r) => r.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: TurnixTheme.petrol,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        foregroundColor: Colors.white,
        title: const TurnixLogo(
          iconSize: 26,
          titleSize: 18,
          subtitleSize: 12,
          iconColor: Color(0xFF38BDF8),
          titleColor: Colors.white,
          subtitleColor: Color(0xFF7DD3FC),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.06),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      _codeSent ? 'Verifica tu correo' : 'Crea tu cuenta · 15 días gratis',
                      style: const TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      _codeSent
                          ? 'Ingresa el código de 6 dígitos que enviamos a ${_emailCtrl.text.trim()}.'
                          : 'Sin tarjeta de crédito. El nombre de tu negocio será definitivo al registrarte.',
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.white.withValues(alpha: 0.72),
                      ),
                    ),
                    const SizedBox(height: 18),
                    if (!_codeSent) ...[
                      _darkInput(_nombreCtrl, 'Nombre de tu negocio', Icons.storefront_outlined),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        initialValue: _vertical,
                        dropdownColor: const Color(0xFF0A2735),
                        style: const TextStyle(color: Colors.white),
                        decoration: InputDecoration(
                          labelText: 'Categoría del negocio',
                          labelStyle: TextStyle(color: Colors.white.withValues(alpha: 0.75)),
                          fillColor: Colors.black.withValues(alpha: 0.28),
                        ),
                        items: _verticales
                            .map((v) => DropdownMenuItem(value: v, child: Text(v)))
                            .toList(),
                        onChanged: (v) => setState(() => _vertical = v ?? 'Barbería'),
                      ),
                      const SizedBox(height: 12),
                      _darkInput(_emailCtrl, 'Correo electrónico', Icons.email_outlined,
                          keyboard: TextInputType.emailAddress),
                      const SizedBox(height: 12),
                      _darkInput(_telCtrl, 'WhatsApp del negocio (10 dígitos)', Icons.phone_outlined,
                          keyboard: TextInputType.phone),
                      const SizedBox(height: 12),
                      _darkInput(_ciudadCtrl, 'Ciudad (ej. Medellín, Bogotá)', Icons.location_on_outlined),
                      const SizedBox(height: 12),
                      _darkInput(_passCtrl, 'Contraseña (mínimo 6 caracteres)', Icons.lock_outline,
                          obscure: true),
                      const SizedBox(height: 12),
                      CheckboxListTile(
                        value: _aceptoTerminos,
                        onChanged: (v) => setState(() => _aceptoTerminos = v ?? false),
                        contentPadding: EdgeInsets.zero,
                        controlAffinity: ListTileControlAffinity.leading,
                        activeColor: const Color(0xFF0EA5E9),
                        title: const Text(
                          'Acepto los Términos y Condiciones de Turnix Studio.',
                          style: TextStyle(color: Colors.white70, fontSize: 12.5),
                        ),
                      ),
                      CheckboxListTile(
                        value: _aceptoPrivacidad,
                        onChanged: (v) => setState(() => _aceptoPrivacidad = v ?? false),
                        contentPadding: EdgeInsets.zero,
                        controlAffinity: ListTileControlAffinity.leading,
                        activeColor: const Color(0xFF0EA5E9),
                        title: const Text(
                          'Autorizo el tratamiento de datos según la Ley 1581 de 2012 (SIC Colombia).',
                          style: TextStyle(color: Colors.white70, fontSize: 12.5),
                        ),
                      ),
                    ] else ...[
                      _darkInput(_otpCtrl, 'Código de 6 dígitos', Icons.pin_outlined,
                          keyboard: TextInputType.number),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 10),
                      Text(
                        _error!,
                        style: const TextStyle(color: Color(0xFFFECACA), fontSize: 13),
                      ),
                    ],
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _busy ? null : (_codeSent ? _verifyAndRegister : _sendOtp),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF0EA5E9),
                        minimumSize: const Size.fromHeight(50),
                      ),
                      child: _busy
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2.3, color: Colors.white),
                            )
                          : Text(_codeSent ? 'Confirmar y crear cuenta' : 'Enviar código al correo'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _darkInput(
    TextEditingController ctrl,
    String label,
    IconData icon, {
    TextInputType keyboard = TextInputType.text,
    bool obscure = false,
  }) {
    return TextField(
      controller: ctrl,
      obscureText: obscure,
      keyboardType: keyboard,
      style: const TextStyle(color: Colors.white),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: TextStyle(color: Colors.white.withValues(alpha: 0.75)),
        prefixIcon: Icon(icon, color: const Color(0xFF7DD3FC)),
        fillColor: Colors.black.withValues(alpha: 0.28),
      ),
    );
  }
}
