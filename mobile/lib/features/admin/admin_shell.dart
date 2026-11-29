import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/widgets/turnix_logo.dart';
import '../../state/app_state.dart';
import 'agenda_tab.dart';
import 'clientes_tab.dart';
import 'equipo_tab.dart';
import 'finanzas_tab.dart';
import 'mas_tab.dart';

class AdminShell extends StatefulWidget {
  const AdminShell({super.key});

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  int _index = 0;

  static const _tabs = <Widget>[
    AgendaTab(),
    ClientesTab(),
    FinanzasTab(),
    EquipoTab(),
    MasTab(),
  ];

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final bizName = app.user['nombre']?.toString() ?? 'Mi Negocio';

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            const TurnixLogo(iconSize: 26, titleSize: 17, subtitleSize: 11),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                bizName,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Sincronizar con la nube',
            icon: const Icon(Icons.sync_rounded),
            onPressed: () async {
              await app.refreshAdminFromCloud();
              if (!context.mounted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Datos sincronizados con Supabase')),
              );
            },
          ),
        ],
      ),
      body: IndexedStack(index: _index, children: _tabs),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.calendar_today_outlined),
            selectedIcon: Icon(Icons.calendar_today),
            label: 'Agenda',
          ),
          NavigationDestination(
            icon: Icon(Icons.people_outline),
            selectedIcon: Icon(Icons.people),
            label: 'Clientes',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(Icons.account_balance_wallet),
            label: 'Finanzas',
          ),
          NavigationDestination(
            icon: Icon(Icons.badge_outlined),
            selectedIcon: Icon(Icons.badge),
            label: 'Equipo',
          ),
          NavigationDestination(
            icon: Icon(Icons.grid_view_outlined),
            selectedIcon: Icon(Icons.grid_view),
            label: 'Más',
          ),
        ],
      ),
    );
  }
}
