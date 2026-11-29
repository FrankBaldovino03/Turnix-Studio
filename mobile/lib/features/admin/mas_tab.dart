import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/api_config.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_state.dart';

class MasTab extends StatelessWidget {
  const MasTab({super.key});

  String _slug(String s) {
    return s
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
        .replaceAll(RegExp(r'^-|-$'), '');
  }

  Future<void> _confirmLogout(BuildContext context, AppState app) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('¿Cerrar sesión?'),
        content: const Text('¿Estás seguro de que deseas salir de tu cuenta?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancelar')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.redAccent),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sí, salir'),
          ),
        ],
      ),
    );
    if (ok == true) await app.logout();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final biz = app.user['nombre']?.toString() ?? 'mi-estudio';
    final bookingUrl = '${ApiConfig.baseUrl}/reservar/${_slug(biz)}';

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 36),
      children: [
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.content_cut_outlined),
                title: const Text('Servicios y precios'),
                subtitle: Text('${app.servicios.length} servicios registrados'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const _ServiciosScreen()),
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.inventory_2_outlined),
                title: const Text('Productos e inventario'),
                subtitle: Text('${app.productos.length} productos en catálogo'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const _ProductosScreen()),
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.link_rounded),
                title: const Text('Enlace público de reservas'),
                subtitle: Text(bookingUrl, maxLines: 1, overflow: TextOverflow.ellipsis),
                trailing: IconButton(
                  icon: const Icon(Icons.copy_rounded),
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: bookingUrl));
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Enlace copiado al portapapeles')),
                    );
                  },
                ),
                onTap: () => launchUrl(Uri.parse(bookingUrl), mode: LaunchMode.externalApplication),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.chat_outlined, color: Color(0xFF25D366)),
                title: const Text('Bot de WhatsApp del negocio'),
                subtitle: const Text('Vincular QR y ver estado en la nube'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const _BotWhatsappScreen()),
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.tune_rounded),
                title: const Text('Configuración del negocio'),
                subtitle: const Text('Perfil (nombre bloqueado), contacto y temas'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const _ConfiguracionScreen()),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Apariencia rápida', style: TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Modo oscuro'),
                  value: app.isDark,
                  onChanged: (v) => app.setTheme(isDark: v),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: TurnixTheme.palettes.values.map((pal) {
                    final selected = app.palette == pal.id;
                    return ChoiceChip(
                      label: Text(pal.name),
                      avatar: CircleAvatar(backgroundColor: pal.primary, radius: 7),
                      selected: selected,
                      onSelected: (_) => app.setTheme(palette: pal.id),
                    );
                  }).toList(),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 18),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            foregroundColor: Colors.redAccent,
            side: const BorderSide(color: Colors.redAccent),
            minimumSize: const Size.fromHeight(48),
          ),
          onPressed: () => _confirmLogout(context, app),
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Cerrar sesión'),
        ),
      ],
    );
  }
}

class _ServiciosScreen extends StatelessWidget {
  const _ServiciosScreen();

  Future<void> _add(BuildContext context, AppState app) async {
    final nomCtrl = TextEditingController();
    final preCtrl = TextEditingController();
    final durCtrl = TextEditingController(text: '30');
    final comCtrl = TextEditingController(text: '40');

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Nuevo servicio', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            TextField(controller: nomCtrl, decoration: const InputDecoration(labelText: 'Nombre del servicio *')),
            const SizedBox(height: 10),
            TextField(controller: preCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Precio COP \$ *')),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(child: TextField(controller: durCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Minutos'))),
                const SizedBox(width: 10),
                Expanded(child: TextField(controller: comCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Comisión %'))),
              ],
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () async {
                final precio = num.tryParse(preCtrl.text.replaceAll(RegExp(r'[^0-9]'), '')) ?? 0;
                if (nomCtrl.text.trim().isEmpty) return;
                await app.addServicio({
                  'id': 'srv-${DateTime.now().millisecondsSinceEpoch}',
                  'nombre': nomCtrl.text.trim(),
                  'precio': precio,
                  'duracion': int.tryParse(durCtrl.text) ?? 30,
                  'comision': int.tryParse(comCtrl.text) ?? 40,
                  'activo': true,
                });
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: const Text('Guardar servicio'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(title: const Text('Servicios')),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _add(context, app),
        child: const Icon(Icons.add),
      ),
      body: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: app.servicios.length,
        itemBuilder: (_, i) {
          final s = app.servicios[i];
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text(s['nombre']?.toString() ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text('${s['duracion'] ?? 30} min · Comisión ${s['comision'] ?? 40}%'),
              trailing: Text(
                AppState.cop(num.tryParse('${s['precio']}') ?? 0),
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _ProductosScreen extends StatelessWidget {
  const _ProductosScreen();

  Future<void> _add(BuildContext context, AppState app) async {
    final nomCtrl = TextEditingController();
    final preCtrl = TextEditingController();
    final stkCtrl = TextEditingController(text: '10');

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Nuevo producto', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            TextField(controller: nomCtrl, decoration: const InputDecoration(labelText: 'Nombre del producto *')),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(child: TextField(controller: preCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Precio COP \$'))),
                const SizedBox(width: 10),
                Expanded(child: TextField(controller: stkCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Stock'))),
              ],
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () async {
                if (nomCtrl.text.trim().isEmpty) return;
                await app.addProducto({
                  'id': 'prd-${DateTime.now().millisecondsSinceEpoch}',
                  'nombre': nomCtrl.text.trim(),
                  'precio': num.tryParse(preCtrl.text.replaceAll(RegExp(r'[^0-9]'), '')) ?? 0,
                  'stock': int.tryParse(stkCtrl.text) ?? 0,
                });
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: const Text('Guardar producto'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(title: const Text('Productos e inventario')),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _add(context, app),
        child: const Icon(Icons.add),
      ),
      body: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: app.productos.length,
        itemBuilder: (_, i) {
          final p = app.productos[i];
          final stk = int.tryParse('${p['stock']}') ?? 0;
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text(p['nombre']?.toString() ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text('Stock disponible: $stk'),
              trailing: Text(
                AppState.cop(num.tryParse('${p['precio']}') ?? 0),
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _BotWhatsappScreen extends StatefulWidget {
  const _BotWhatsappScreen();

  @override
  State<_BotWhatsappScreen> createState() => _BotWhatsappScreenState();
}

class _BotWhatsappScreenState extends State<_BotWhatsappScreen> {
  String _estado = 'idle';
  String _qrDataUrl = '';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final tel = context.read<AppState>().user['telefono']?.toString() ?? '';
    final res = await ApiClient.get('/api/whatsapp/status', query: {'telefono': tel});
    if (!mounted) return;
    final sess = res.data['bot_session'];
    setState(() {
      _loading = false;
      if (sess is Map) {
        _estado = sess['estado']?.toString() ?? 'idle';
        _qrDataUrl = sess['qr']?.toString() ?? '';
      }
    });
  }

  Future<void> _action(String accion) async {
    final tel = context.read<AppState>().user['telefono']?.toString() ?? '';
    setState(() => _loading = true);
    await ApiClient.post('/api/whatsapp/connect', body: {'telefono': tel, 'accion': accion});
    await Future<void>.delayed(const Duration(seconds: 2));
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    Uint8List? qrBytes;
    if (_qrDataUrl.contains('base64,')) {
      try {
        qrBytes = base64Decode(_qrDataUrl.split('base64,').last);
      } catch (_) {}
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Bot de WhatsApp'),
        actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)],
      ),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Center(
          child: _loading
              ? const CircularProgressIndicator()
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _estado == 'connected' ? Icons.check_circle : Icons.qr_code_2,
                      size: 56,
                      color: _estado == 'connected' ? Colors.green : Theme.of(context).colorScheme.primary,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      _estado == 'connected'
                          ? 'Bot conectado 24/7 en la nube'
                          : (_estado == 'qr' ? 'Escanea este código QR' : 'Bot sin vincular'),
                      style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 16),
                    if (qrBytes != null && _estado == 'qr')
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Image.memory(qrBytes, width: 220, height: 220),
                      ),
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: () => _action('conectar'),
                      child: const Text('Conectar / Generar QR'),
                    ),
                    if (_estado == 'connected') ...[
                      const SizedBox(height: 10),
                      TextButton(
                        onPressed: () => _action('desconectar'),
                        child: const Text('Desvincular WhatsApp', style: TextStyle(color: Colors.redAccent)),
                      ),
                    ],
                  ],
                ),
        ),
      ),
    );
  }
}

class _ConfiguracionScreen extends StatefulWidget {
  const _ConfiguracionScreen();

  @override
  State<_ConfiguracionScreen> createState() => _ConfiguracionScreenState();
}

class _ConfiguracionScreenState extends State<_ConfiguracionScreen> {
  late TextEditingController _nombreCtrl;
  late TextEditingController _emailCtrl;
  late TextEditingController _ciudadCtrl;
  late TextEditingController _dirCtrl;
  late TextEditingController _telCtrl;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final u = context.read<AppState>().user;
    _nombreCtrl = TextEditingController(text: u['nombre']?.toString() ?? '');
    _emailCtrl = TextEditingController(text: u['email']?.toString() ?? '');
    _ciudadCtrl = TextEditingController(text: u['ciudad']?.toString() ?? '');
    _dirCtrl = TextEditingController(text: u['direccion']?.toString() ?? '');
    _telCtrl = TextEditingController(text: u['telefono']?.toString() ?? '');
  }

  @override
  void dispose() {
    _nombreCtrl.dispose();
    _emailCtrl.dispose();
    _ciudadCtrl.dispose();
    _dirCtrl.dispose();
    _telCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    return Scaffold(
      appBar: AppBar(title: const Text('Configuración del negocio')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          TextField(
            controller: _nombreCtrl,
            enabled: false,
            decoration: const InputDecoration(
              labelText: 'Nombre del negocio (inmutable)',
              helperText: 'El nombre del negocio no se puede modificar una vez creada la cuenta.',
            ),
          ),
          const SizedBox(height: 14),
          TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Correo electrónico')),
          const SizedBox(height: 12),
          TextField(controller: _ciudadCtrl, decoration: const InputDecoration(labelText: 'Ciudad')),
          const SizedBox(height: 12),
          TextField(controller: _dirCtrl, decoration: const InputDecoration(labelText: 'Dirección del local')),
          const SizedBox(height: 12),
          TextField(controller: _telCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'WhatsApp (+57)')),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _saving
                ? null
                : () async {
                    setState(() => _saving = true);
                    await app.updateAdminProfile(
                      email: _emailCtrl.text,
                      ciudad: _ciudadCtrl.text,
                      direccion: _dirCtrl.text,
                      telefono: _telCtrl.text,
                    );
                    if (!context.mounted) return;
                    setState(() => _saving = false);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Perfil guardado en Supabase')),
                    );
                  },
            child: const Text('Guardar cambios'),
          ),
        ],
      ),
    );
  }
}
