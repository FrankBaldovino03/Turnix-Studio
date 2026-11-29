import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/turnix_logo.dart';
import '../../state/app_state.dart';

class WorkerShell extends StatefulWidget {
  const WorkerShell({super.key});

  @override
  State<WorkerShell> createState() => _WorkerShellState();
}

class _WorkerShellState extends State<WorkerShell> {
  int _index = 0;

  Future<void> _openNotifs(BuildContext context, AppState app) async {
    final items = app.workerTodayUnreadNotifs;
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Notificaciones de hoy',
              style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 10),
            if (items.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Text(
                  'Estás al día. No tienes notificaciones nuevas para hoy.',
                  textAlign: TextAlign.center,
                ),
              )
            else
              ...items.map(
                (c) => ListTile(
                  leading: const Icon(Icons.event_note_outlined),
                  title: Text('Reserva: ${c['cliente'] ?? ''}'),
                  subtitle: Text('${c['servicio'] ?? ''} · Hoy · ${c['hora'] ?? ''}'),
                ),
              ),
          ],
        ),
      ),
    );
    // Al cerrar, las notificaciones vistas se marcan como leídas para que no reaparezcan
    if (items.isNotEmpty) {
      await app.markWorkerNotifsRead(items.map((c) => 'wp-res:${c['id']}'));
    }
  }

  Future<void> _confirmLogout(BuildContext context, AppState app) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('¿Cerrar sesión?'),
        content: const Text('¿Estás seguro de que deseas salir de tu portal?'),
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
    final unread = app.workerTodayUnreadNotifs.length;

    return Scaffold(
      appBar: AppBar(
        title: const TurnixLogo(iconSize: 26, titleSize: 17, subtitleSize: 11),
        actions: [
          IconButton(
            tooltip: 'Notificaciones de hoy',
            onPressed: () => _openNotifs(context, app),
            icon: Badge(
              isLabelVisible: unread > 0,
              label: Text('$unread'),
              child: const Icon(Icons.notifications_none_rounded),
            ),
          ),
          IconButton(
            tooltip: 'Actualizar',
            icon: const Icon(Icons.sync_rounded),
            onPressed: app.refreshWorkerFromCloud,
          ),
        ],
      ),
      body: IndexedStack(
        index: _index,
        children: [
          const _WorkerCitasTab(),
          const _WorkerGananciasTab(),
          _WorkerPerfilTab(onLogout: () => _confirmLogout(context, app)),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.calendar_today_outlined),
            selectedIcon: Icon(Icons.calendar_today),
            label: 'Mis Citas',
          ),
          NavigationDestination(
            icon: Icon(Icons.wallet_outlined),
            selectedIcon: Icon(Icons.wallet),
            label: 'Ganancias',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Mi Perfil',
          ),
        ],
      ),
    );
  }
}

class _WorkerCitasTab extends StatelessWidget {
  const _WorkerCitasTab();

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final hoy = AppState.todayIso();
    final raw = app.workerData['citas'];
    final citas = (raw is List ? raw : const [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .where((c) => (c['fecha']?.toString() ?? '').compareTo(hoy) >= 0 && c['estado'] != 'cancelada')
        .toList();

    return RefreshIndicator(
      onRefresh: app.refreshWorkerFromCloud,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Próximas citas (${citas.length})',
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 12),
          if (citas.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text('No tienes citas próximas asignadas.', textAlign: TextAlign.center),
              ),
            )
          else
            ...citas.map(
              (c) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  title: Text(
                    c['cliente']?.toString() ?? 'Cliente',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  subtitle: Text('${c['servicio'] ?? ''} · ${c['fecha'] ?? ''} · ${c['hora'] ?? ''}'),
                  trailing: Text(
                    c['estado']?.toString() ?? '',
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _WorkerGananciasTab extends StatelessWidget {
  const _WorkerGananciasTab();

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final raw = app.workerData['citas'];
    final completadas = (raw is List ? raw : const [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .where((c) => c['estado'] == 'completada' || c['estado'] == 'pagada')
        .toList();

    final total = completadas.fold<num>(
      0,
      (acc, c) => acc + (num.tryParse('${c['comision'] ?? c['precio']}') ?? 0),
    );

    return RefreshIndicator(
      onRefresh: app.refreshWorkerFromCloud,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Servicios completados / pagados'),
                  const SizedBox(height: 6),
                  Text(
                    '${completadas.length} servicios · ${AppState.cop(total)}',
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _WorkerPerfilTab extends StatefulWidget {
  final VoidCallback onLogout;
  const _WorkerPerfilTab({required this.onLogout});

  @override
  State<_WorkerPerfilTab> createState() => _WorkerPerfilTabState();
}

class _WorkerPerfilTabState extends State<_WorkerPerfilTab> {
  late TextEditingController _telCtrl;
  late TextEditingController _emailCtrl;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final tr = context.read<AppState>().workerData['trabajador'];
    final map = tr is Map ? tr : const {};
    _telCtrl = TextEditingController(
      text: (map['telefono']?.toString() ?? '').replaceAll(RegExp(r'\D'), ''),
    );
    _emailCtrl = TextEditingController(text: map['correo']?.toString() ?? '');
  }

  @override
  void dispose() {
    _telCtrl.dispose();
    _emailCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final tr = app.workerData['trabajador'] is Map ? app.workerData['trabajador'] as Map : const {};
    final neg = app.workerData['negocio'] is Map ? app.workerData['negocio'] as Map : const {};

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tr['nombre']?.toString() ?? 'Trabajador',
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 4),
                Text('${tr['cargo'] ?? 'Trabajador'} · ${neg['nombre'] ?? 'Turnix Studio'}'),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Datos de contacto', style: TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 12),
                TextField(
                  controller: _telCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'WhatsApp (+57 · 10 dígitos)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Correo electrónico'),
                ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: _saving
                      ? null
                      : () async {
                          setState(() => _saving = true);
                          final err = await app.updateWorkerProfile(
                            telefono: _telCtrl.text,
                            correo: _emailCtrl.text,
                          );
                          if (!context.mounted) return;
                          setState(() => _saving = false);
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text(err ?? 'Perfil actualizado en Supabase')),
                          );
                        },
                  child: const Text('Guardar cambios'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Personalizar apariencia', style: TextStyle(fontWeight: FontWeight.w800)),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Modo oscuro'),
                  value: app.isDark,
                  onChanged: (v) => app.setTheme(isDark: v),
                ),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: TurnixTheme.palettes.values.map((pal) {
                    return ChoiceChip(
                      label: Text(pal.name),
                      avatar: CircleAvatar(backgroundColor: pal.primary, radius: 7),
                      selected: app.palette == pal.id,
                      onSelected: (_) => app.setTheme(palette: pal.id),
                    );
                  }).toList(),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            foregroundColor: Colors.redAccent,
            side: const BorderSide(color: Colors.redAccent),
            minimumSize: const Size.fromHeight(48),
          ),
          onPressed: widget.onLogout,
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Cerrar sesión'),
        ),
      ],
    );
  }
}
